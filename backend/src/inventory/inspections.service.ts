import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  FileRef,
  Inspection,
  InspectionComparison,
  InspectionDetail,
  InspectionLine,
  Paginated,
  Signature,
} from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { formatLkr, fromCents, toCents } from '../common/money/money';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { ClockService } from '../common/time/clock.service';
import { dbDate, formatDisplayDate, isoDate } from '../common/time/dates';
import { DocumentsService } from '../documents/documents.service';
import { FilesService, type UploadedFileLike } from '../files/files.service';
import type { Db } from '../prisma/prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { copyInventoryLines, recalcInspection } from './inspection-lines';
import { comparisonChange, damageDeduction } from './inspection-rules';
import type { CreateInspectionDto, InspectionFiltersDto, UpdateInspectionLineDto } from './inventory.dto';
import { PHOTO_RULES } from './inventory.service';
import { SignaturesService, type SignInput } from './signatures.service';

const INSPECTION_INCLUDE = {
  unit: { select: { unitNo: true } },
  lease: { select: { tenantId: true, tenant: { select: { fullName: true } } } },
  inspector: { select: { name: true } },
} satisfies Prisma.InspectionInclude;
type InspectionRow = Prisma.InspectionGetPayload<{ include: typeof INSPECTION_INCLUDE }>;

const LINE_INCLUDE = { photos: { include: { file: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } } satisfies Prisma.InspectionLineInclude;
type LineRow = Prisma.InspectionLineGetPayload<{ include: typeof LINE_INCLUDE }>;

const SORT = {
  date: (d: Prisma.SortOrder) => [{ date: d }, { createdAt: d }],
  unitNo: (d: Prisma.SortOrder) => ({ unit: { unitNo: d } }),
  tenantName: (d: Prisma.SortOrder) => ({ lease: { tenant: { fullName: d } } }),
  type: (d: Prisma.SortOrder) => ({ type: d }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  totalDeductionCents: (d: Prisma.SortOrder) => ({ totalDeduction: d }),
};

const kind = (type: string) => (type === 'MOVE_IN' ? 'move-in' : 'move-out');

/**
 * Move-in and move-out inspections (handover 4.9). Lines are copied when the inspection is created,
 * with a snapshot of the replacement cost, so later price edits never change it.
 */
@Injectable()
export class InspectionsService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly signatures: SignaturesService,
  ) {}

  async list(query: InspectionFiltersDto, user: AuthUser): Promise<Paginated<Inspection>> {
    const and: Prisma.InspectionWhereInput[] = [];
    if (user.role === 'TENANT') and.push({ lease: { tenantId: user.tenantId ?? '' } });
    if (query.leaseId) and.push({ leaseId: query.leaseId });
    if (query.unitId) and.push({ unitId: query.unitId });
    if (query.type) and.push({ type: query.type });
    if (query.status) and.push({ status: query.status });
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({ OR: [{ unit: { unitNo: contains } }, { lease: { tenant: { fullName: contains } } }, { inspector: { name: contains } }] });
    }
    const where: Prisma.InspectionWhereInput = { AND: and };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.inspection.findMany({
        where,
        include: INSPECTION_INCLUDE,
        orderBy: orderByFor<Prisma.InspectionOrderByWithRelationInput>(query.sort, SORT, '-date'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.inspection.count({ where }),
    ]);
    return toPaginated(rows.map(toInspection), total, window);
  }

  async get(id: string, user: AuthUser): Promise<InspectionDetail> {
    await this.visible(this.prisma, id, user);
    return this.detail(this.prisma, id);
  }

  /** SCHEDULED for a future date, otherwise IN_PROGRESS. 409 while an unfinished one of that type exists. */
  async create(body: CreateInspectionDto, user: AuthUser): Promise<InspectionDetail> {
    const today = this.clock.today();
    const id = await this.prisma.$transaction(async (tx) => {
      const lease = await tx.lease.findUnique({ where: { id: body.leaseId }, select: { id: true, unitId: true, unit: { select: { unitNo: true } } } });
      if (!lease) throw Errors.notFound('Lease');
      const inspectorId = body.inspectorId ?? user.id;
      const inspector = await tx.user.findFirst({ where: { id: inspectorId, status: 'ACTIVE', role: { not: 'TENANT' } }, select: { id: true } });
      if (!inspector) throw Errors.invalid('Choose an inspector from the staff', { inspectorId: ['Choose an inspector'] });
      const open = await tx.inspection.count({ where: { leaseId: lease.id, type: body.type, status: { not: 'SIGNED' } } });
      if (open > 0) throw Errors.conflict(`An unfinished ${kind(body.type)} inspection already exists`);

      const inspection = await tx.inspection.create({
        data: {
          leaseId: lease.id,
          unitId: lease.unitId,
          type: body.type,
          date: dbDate(body.date),
          inspectorId: inspector.id,
          status: body.date > today ? 'SCHEDULED' : 'IN_PROGRESS',
          notes: body.notes ?? null,
          createdAt: this.clock.now(),
        },
      });
      await copyInventoryLines(tx, inspection);
      await this.audit.record(tx, { action: 'CREATE', entity: 'Inspection', entityId: inspection.id, after: { type: body.type, unitNo: lease.unit.unitNo, date: body.date } });
      return inspection.id;
    });
    return this.detail(this.prisma, id);
  }

  /**
   * Edits one line. A SCHEDULED inspection starts on the first edit. On a move-out the deduction is
   * recalculated when the quantity or condition changes, unless the request sets it (staff override).
   */
  async updateLine(id: string, lineId: string, body: UpdateInspectionLineDto): Promise<InspectionLine> {
    return this.prisma.$transaction(async (tx) => {
      const { inspection, line } = await this.editableLine(tx, id, lineId);
      const quantityFound = body.quantityFound ?? line.quantityFound;
      const condition = body.condition ?? line.condition;
      let deduction = toCents(line.deduction);
      if (inspection.type === 'MOVE_OUT') {
        if (body.deductionCents !== undefined) deduction = body.deductionCents;
        else if (body.quantityFound !== undefined || body.condition !== undefined) {
          deduction = damageDeduction({ quantityExpected: line.quantityExpected, quantityFound, condition, replacementCostCents: toCents(line.replacementCost) });
        }
      }
      const row = await tx.inspectionLine.update({
        where: { id: lineId },
        data: { quantityFound, condition, remarks: body.remarks === undefined ? undefined : body.remarks, deduction: fromCents(deduction) },
        include: LINE_INCLUDE,
      });
      await recalcInspection(tx, inspection.id, inspection.type, inspection.status === 'SCHEDULED');
      return this.toLine(row);
    });
  }

  async addLinePhoto(id: string, lineId: string, file: UploadedFileLike | undefined, user: AuthUser): Promise<FileRef> {
    return this.prisma.$transaction(async (tx) => {
      await this.editableLine(tx, id, lineId);
      const stored = await this.files.store(tx, file, PHOTO_RULES, user.id);
      await tx.inspectionLinePhoto.create({ data: { lineId, fileId: stored.id } });
      return this.files.toRef(stored);
    });
  }

  async complete(id: string): Promise<Inspection> {
    await this.prisma.$transaction(async (tx) => {
      const inspection = await tx.inspection.findUnique({ where: { id }, select: { status: true, type: true } });
      if (!inspection) throw Errors.notFound('Inspection');
      if (inspection.status === 'COMPLETED' || inspection.status === 'SIGNED') throw Errors.conflict('Inspection is already completed');
      await tx.inspection.update({ where: { id }, data: { status: 'COMPLETED' } });
      await recalcInspection(tx, id, inspection.type, false);
      await this.audit.record(tx, { action: 'UPDATE', entity: 'Inspection', entityId: id, before: { status: inspection.status }, after: { status: 'COMPLETED' } });
    });
    return toInspection(await this.prisma.inspection.findUniqueOrThrow({ where: { id }, include: INSPECTION_INCLUDE }));
  }

  /** Only a COMPLETED inspection can be signed. Tenant plus manager makes it SIGNED. */
  async sign(id: string, input: SignInput, user: AuthUser): Promise<Signature> {
    return this.prisma.$transaction(async (tx) => {
      const inspection = await this.visible(tx, id, user);
      if (inspection.status === 'SIGNED') throw Errors.conflict('The inspection is already signed');
      if (inspection.status !== 'COMPLETED') throw Errors.conflict('Complete the inspection before signing');
      const signature = await this.signatures.sign(tx, { type: 'INSPECTION', id }, input, user, this.clock.now());
      if (await this.signatures.bothSigned(tx, 'INSPECTION', id)) await tx.inspection.update({ where: { id }, data: { status: 'SIGNED' } });
      await this.audit.record(tx, { action: 'SIGN', entity: 'Inspection', entityId: id, after: { signerType: input.signerType, signerName: input.signerName } });
      return signature;
    });
  }

  /** Move-out lines next to the latest move-in (handover 4.9). 422 for a move-in. */
  async compare(id: string, user: AuthUser): Promise<InspectionComparison> {
    const inspection = await this.visible(this.prisma, id, user);
    if (inspection.type !== 'MOVE_OUT') throw Errors.invalid('Only a move-out inspection can be compared');
    const [lines, moveIn] = await Promise.all([
      this.prisma.inspectionLine.findMany({ where: { inspectionId: id }, orderBy: { position: 'asc' } }),
      this.prisma.inspection.findFirst({
        where: { leaseId: inspection.leaseId, type: 'MOVE_IN' },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        include: { lines: true },
      }),
    ]);
    const before = new Map((moveIn?.lines ?? []).map((l) => [l.itemId, l]));
    const rows = lines.map((line) => {
      const seen = before.get(line.itemId);
      const moveInQuantity = seen ? seen.quantityFound : line.quantityExpected;
      const moveInCondition = seen ? seen.condition : line.condition;
      const replacementCostCents = toCents(line.replacementCost);
      return {
        itemId: line.itemId,
        itemName: line.itemName,
        category: line.category,
        moveInQuantity,
        moveInCondition,
        moveOutQuantity: line.quantityFound,
        moveOutCondition: line.condition,
        change: comparisonChange({ quantity: moveInQuantity, condition: moveInCondition }, { quantity: line.quantityFound, condition: line.condition }),
        replacementCostCents,
        suggestedDeductionCents: damageDeduction({ quantityExpected: line.quantityExpected, quantityFound: line.quantityFound, condition: line.condition, replacementCostCents }),
        appliedDeductionCents: toCents(line.deduction),
      };
    });
    return {
      leaseId: inspection.leaseId,
      moveInInspectionId: moveIn?.id ?? null,
      moveOutInspectionId: id,
      lines: rows,
      totalSuggestedCents: rows.reduce((sum, l) => sum + l.suggestedDeductionCents, 0),
      totalAppliedCents: rows.reduce((sum, l) => sum + l.appliedDeductionCents, 0),
    };
  }

  async pdf(id: string, user: AuthUser): Promise<{ bytes: Buffer; filename: string }> {
    await this.visible(this.prisma, id, user);
    const d = await this.detail(this.prisma, id);
    const title = `${d.type === 'MOVE_IN' ? 'Move-in' : 'Move-out'} inspection: unit ${d.unitNo}`;
    const lines = [
      `Tenant ${d.tenantName}`,
      `Date ${formatDisplayDate(d.date)}   Inspector ${d.inspectorName}   Status ${d.status.toLowerCase().replace('_', ' ')}`,
      ...(d.notes ? [`Notes: ${d.notes}`] : []),
      '',
      ...d.lines.map(
        (l) =>
          `${l.itemName}: found ${l.quantityFound} of ${l.quantityExpected}, ${l.condition.toLowerCase()}${l.remarks ? ` (${l.remarks})` : ''}${d.type === 'MOVE_OUT' && l.deductionCents ? `   deduction ${formatLkr(l.deductionCents)}` : ''}`,
      ),
      '',
      ...(d.type === 'MOVE_OUT' ? [`Total deductions ${formatLkr(d.totalDeductionCents)}`] : []),
      ...d.signatures.map((s) => `Signed by ${s.signerName} (${s.signerType.toLowerCase()}) on ${formatDisplayDate(s.signedAt.slice(0, 10))}`),
    ];
    return { bytes: await this.documents.pdf(title, lines), filename: `inspection-${d.unitNo}-${d.type === 'MOVE_IN' ? 'move-in' : 'move-out'}.pdf` };
  }

  // ---------------------------------------------------------------------------------------

  /** 404 for an unknown inspection, 403 for a tenant asking about someone else's lease. */
  private async visible(db: Db, id: string, user: AuthUser): Promise<InspectionRow> {
    const row = await db.inspection.findUnique({ where: { id }, include: INSPECTION_INCLUDE });
    if (!row) throw Errors.notFound('Inspection');
    if (user.role === 'TENANT' && row.lease.tenantId !== user.tenantId) throw Errors.forbidden();
    return row;
  }

  private async editableLine(db: Db, id: string, lineId: string) {
    const inspection = await db.inspection.findUnique({ where: { id }, select: { id: true, type: true, status: true } });
    if (!inspection) throw Errors.notFound('Inspection');
    const line = await db.inspectionLine.findUnique({ where: { id: lineId } });
    if (!line) throw Errors.notFound('Inspection line');
    if (line.inspectionId !== id) throw Errors.forbidden();
    if (inspection.status === 'SIGNED') throw Errors.conflict('A signed inspection cannot be changed');
    return { inspection, line };
  }

  private async detail(db: Db, id: string): Promise<InspectionDetail> {
    const [row, lines, signatures] = await Promise.all([
      db.inspection.findUniqueOrThrow({ where: { id }, include: INSPECTION_INCLUDE }),
      db.inspectionLine.findMany({ where: { inspectionId: id }, include: LINE_INCLUDE, orderBy: { position: 'asc' } }),
      this.signatures.list(db, 'INSPECTION', id),
    ]);
    return { ...toInspection(row), lines: lines.map((l) => this.toLine(l)), signatures };
  }

  private toLine(row: LineRow): InspectionLine {
    return {
      id: row.id,
      inspectionId: row.inspectionId,
      itemId: row.itemId,
      itemName: row.itemName,
      category: row.category,
      quantityExpected: row.quantityExpected,
      quantityFound: row.quantityFound,
      condition: row.condition,
      photos: row.photos.map((p) => this.files.toRef(p.file)),
      remarks: row.remarks,
      deductionCents: toCents(row.deduction),
      replacementCostCents: toCents(row.replacementCost),
    };
  }
}

export function toInspection(row: InspectionRow): Inspection {
  return {
    id: row.id,
    leaseId: row.leaseId,
    unitId: row.unitId,
    unitNo: row.unit.unitNo,
    tenantName: row.lease.tenant.fullName,
    type: row.type,
    date: isoDate(row.date),
    inspectorId: row.inspectorId,
    inspectorName: row.inspector.name,
    status: row.status,
    notes: row.notes,
    totalDeductionCents: toCents(row.totalDeduction),
  };
}
