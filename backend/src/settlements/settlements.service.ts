import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { DepositSettlement, Paginated, SettlementDetail, Signature } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { formatLkr, toCents } from '../common/money/money';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { ClockService } from '../common/time/clock.service';
import { formatDisplayDate, isoDateTime } from '../common/time/dates';
import { DocumentsService } from '../documents/documents.service';
import { FilesService } from '../files/files.service';
import { SignaturesService, type SignInput } from '../inventory/signatures.service';
import { NotificationDispatcher } from '../notifications/dispatcher.service';
import { Notifier } from '../notifications/notifier';
import type { Db } from '../prisma/prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettlementEngine } from './settlement-engine';
import type { SettlementFiltersDto } from './settlements.dto';

const SETTLEMENT_INCLUDE = {
  lease: { select: { tenantId: true, unit: { select: { unitNo: true } }, tenant: { select: { fullName: true } } } },
  approvedBy: { select: { name: true } },
} satisfies Prisma.DepositSettlementInclude;
type SettlementRow = Prisma.DepositSettlementGetPayload<{ include: typeof SETTLEMENT_INCLUDE }>;

const SORT = {
  createdAt: (d: Prisma.SortOrder) => [{ createdAt: d }, { id: d }],
  unitNo: (d: Prisma.SortOrder) => ({ lease: { unit: { unitNo: d } } }),
  tenantName: (d: Prisma.SortOrder) => ({ lease: { tenant: { fullName: d } } }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  refundCents: (d: Prisma.SortOrder) => ({ refund: d }),
  depositCents: (d: Prisma.SortOrder) => ({ deposit: d }),
};

/** Deposit settlements (handover 3.10 and 4.10). The money rules live in SettlementEngine. */
@Injectable()
export class SettlementsService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly engine: SettlementEngine,
    private readonly signatures: SignaturesService,
    private readonly notifier: Notifier,
    private readonly dispatcher: NotificationDispatcher,
  ) {}

  async list(query: SettlementFiltersDto, user: AuthUser): Promise<Paginated<DepositSettlement>> {
    const and: Prisma.DepositSettlementWhereInput[] = [];
    if (user.role === 'TENANT') and.push({ lease: { tenantId: user.tenantId ?? '' } });
    if (query.status) and.push({ status: query.status });
    if (query.leaseId) and.push({ leaseId: query.leaseId });
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({ OR: [{ lease: { unit: { unitNo: contains } } }, { lease: { tenant: { fullName: contains } } }] });
    }
    const where: Prisma.DepositSettlementWhereInput = { AND: and };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.depositSettlement.findMany({
        where,
        include: SETTLEMENT_INCLUDE,
        orderBy: orderByFor<Prisma.DepositSettlementOrderByWithRelationInput>(query.sort, SORT, '-createdAt'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.depositSettlement.count({ where }),
    ]);
    return toPaginated(rows.map(toSettlement), total, window);
  }

  async get(id: string, user: AuthUser): Promise<SettlementDetail> {
    await this.visible(this.prisma, id, user);
    return this.detail(this.prisma, id);
  }

  /** Creates or recalculates the DRAFT for a lease in MOVE_OUT. */
  async calculate(leaseId: string): Promise<SettlementDetail> {
    const id = await this.prisma.$transaction(async (tx) => {
      const lease = await tx.lease.findUnique({ where: { id: leaseId }, select: { id: true } });
      if (!lease) throw Errors.notFound('Lease');
      const settlementId = await this.engine.calculate(tx, leaseId, this.clock.today(), this.clock.now());
      const row = await tx.depositSettlement.findUniqueOrThrow({ where: { id: settlementId } });
      await this.audit.record(tx, { action: 'SETTLE', entity: 'DepositSettlement', entityId: settlementId, after: { leaseId, refundCents: toCents(row.refund) } });
      return settlementId;
    });
    return this.detail(this.prisma, id);
  }

  /** Only while DRAFT or PENDING_APPROVAL. Tenant plus manager moves DRAFT to PENDING_APPROVAL. */
  async sign(id: string, input: SignInput, user: AuthUser): Promise<Signature> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.visible(tx, id, user);
      if (row.status !== 'DRAFT' && row.status !== 'PENDING_APPROVAL') throw Errors.conflict('The settlement is no longer open for signatures');
      const signature = await this.signatures.sign(tx, { type: 'SETTLEMENT', id }, input, user, this.clock.now());
      if (row.status === 'DRAFT' && (await this.signatures.bothSigned(tx, 'SETTLEMENT', id))) {
        await tx.depositSettlement.update({ where: { id }, data: { status: 'PENDING_APPROVAL' } });
      }
      await this.audit.record(tx, { action: 'SIGN', entity: 'DepositSettlement', entityId: id, after: { signerType: input.signerType, signerName: input.signerName } });
      return signature;
    });
  }

  async approve(id: string, user: AuthUser): Promise<SettlementDetail> {
    await this.prisma.$transaction(async (tx) => {
      await this.engine.approve(tx, id, user.id, this.clock.now());
      await this.audit.record(tx, { action: 'APPROVE', entity: 'DepositSettlement', entityId: id, before: { status: 'PENDING_APPROVAL' }, after: { status: 'APPROVED' } });
    });
    return this.detail(this.prisma, id);
  }

  /** Posts the money, closes the lease, then emails the statement after commit. */
  async complete(id: string, user: AuthUser): Promise<SettlementDetail> {
    const today = this.clock.today();
    const at = this.clock.now();
    await this.prisma.$transaction(async (tx) => {
      const done = await this.engine.complete(tx, id, { userId: user.id, today, at });
      await this.audit.record(tx, { action: 'UPDATE', entity: 'DepositSettlement', entityId: id, before: { status: 'APPROVED' }, after: { status: 'COMPLETED', refundCents: done.refundCents } });
      const statement = await this.statement(tx, id);
      const file = await this.files.storeBytes(tx, statement.bytes, statement.filename, 'application/pdf', user.id);
      await this.notifier.notifyTenant(tx, {
        event: 'SETTLEMENT_STATEMENT',
        tenantId: done.tenantId,
        vars: { unit_no: done.unitNo, refund: formatLkr(Math.abs(done.refundCents)), outcome: done.refundCents >= 0 ? 'refund' : 'balance due' },
        related: { type: 'SETTLEMENT', id },
        date: today,
        at,
        emailFooter: `Settlement statement: ${this.files.toRef(file).url}`,
      });
    });
    this.dispatcher.kick();
    return this.detail(this.prisma, id);
  }

  async pdf(id: string, user: AuthUser): Promise<{ bytes: Buffer; filename: string }> {
    await this.visible(this.prisma, id, user);
    return this.statement(this.prisma, id);
  }

  // ---------------------------------------------------------------------------------------

  private async visible(db: Db, id: string, user: AuthUser): Promise<SettlementRow> {
    const row = await db.depositSettlement.findUnique({ where: { id }, include: SETTLEMENT_INCLUDE });
    if (!row) throw Errors.notFound('Settlement');
    if (user.role === 'TENANT' && row.lease.tenantId !== user.tenantId) throw Errors.forbidden();
    return row;
  }

  private async detail(db: Db, id: string): Promise<SettlementDetail> {
    const [row, signatures] = await Promise.all([
      db.depositSettlement.findUniqueOrThrow({ where: { id }, include: SETTLEMENT_INCLUDE }),
      this.signatures.list(db, 'SETTLEMENT', id),
    ]);
    return { ...toSettlement(row), signatures };
  }

  /** Statement PDF: every deduction line, the outcome and the signatures (handover 4.10). */
  private async statement(db: Db, id: string): Promise<{ bytes: Buffer; filename: string }> {
    const d = await this.detail(db, id);
    const damaged = d.moveOutInspectionId
      ? await db.inspectionLine.findMany({
          where: { inspectionId: d.moveOutInspectionId, deduction: { gt: 0 } },
          orderBy: { position: 'asc' },
          select: { itemName: true, quantityExpected: true, quantityFound: true, condition: true, deduction: true },
        })
      : [];
    const refund = d.refundCents;
    const body = [
      `Tenant ${d.tenantName}`,
      `Status ${d.status.toLowerCase().replace('_', ' ')}${d.completedAt ? `, completed ${formatDisplayDate(d.completedAt.slice(0, 10))}` : ''}`,
      '',
      `Security deposit                ${formatLkr(d.depositCents)}`,
      `Less outstanding rent           ${formatLkr(d.outstandingRentCents)}`,
      `Less late payment penalties     ${formatLkr(d.penaltiesCents)}`,
      `Less maintenance charges        ${formatLkr(d.maintenanceCents)}`,
      `Less damage charges             ${formatLkr(d.damagesCents)}`,
      ...damaged.map((l) => `    ${l.itemName}: found ${l.quantityFound} of ${l.quantityExpected}, ${l.condition.toLowerCase()}   ${formatLkr(toCents(l.deduction))}`),
      '',
      refund >= 0 ? `Refund to tenant                ${formatLkr(refund)}` : `Balance due from tenant         ${formatLkr(-refund)}`,
      '',
      ...(d.approvedByName && d.approvedAt ? [`Approved by ${d.approvedByName} on ${formatDisplayDate(d.approvedAt.slice(0, 10))}`] : []),
      ...d.signatures.map((s) => `Signed by ${s.signerName} (${s.signerType.toLowerCase()}) on ${formatDisplayDate(s.signedAt.slice(0, 10))}`),
    ];
    return { bytes: await this.documents.pdf(`Deposit settlement: unit ${d.unitNo}`, body), filename: `settlement-${d.unitNo}.pdf` };
  }
}

export function toSettlement(row: SettlementRow): DepositSettlement {
  return {
    id: row.id,
    leaseId: row.leaseId,
    unitNo: row.lease.unit.unitNo,
    tenantName: row.lease.tenant.fullName,
    depositCents: toCents(row.deposit),
    outstandingRentCents: toCents(row.outstandingRent),
    penaltiesCents: toCents(row.penalties),
    maintenanceCents: toCents(row.maintenance),
    damagesCents: toCents(row.damages),
    refundCents: toCents(row.refund),
    status: row.status,
    moveOutInspectionId: row.moveOutInspectionId,
    approvedById: row.approvedById,
    approvedByName: row.approvedBy?.name ?? null,
    approvedAt: row.approvedAt ? isoDateTime(row.approvedAt) : null,
    completedAt: row.completedAt ? isoDateTime(row.completedAt) : null,
    createdAt: isoDateTime(row.createdAt),
  };
}
