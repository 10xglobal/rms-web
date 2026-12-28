import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AgreementDocument, Lease, Paginated } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { fromCents, toCents } from '../common/money/money';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { ClockService } from '../common/time/clock.service';
import { addDays, addMonths, dbDate, isoDate, isoDateOrNull, isoDateTime } from '../common/time/dates';
import { FilesService, type UploadedFileLike } from '../files/files.service';
import type { Db } from '../prisma/prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { LIVE_LEASE_STATUSES, daysToExpiry, leaseStatusWhere, reportedLeaseStatus } from './lease-status';
import type { CreateLeaseDto, LeaseFiltersDto, RenewLeaseDto, TerminateLeaseDto, UpdateLeaseDto } from './leases.dto';

export const LEASE_INCLUDE = {
  unit: { select: { unitNo: true } },
  tenant: { select: { fullName: true } },
  _count: { select: { agreements: true } },
} satisfies Prisma.LeaseInclude;
type LeaseRow = Prisma.LeaseGetPayload<{ include: typeof LEASE_INCLUDE }>;

const AGREEMENT_INCLUDE = { file: true, uploadedBy: { select: { name: true } } } satisfies Prisma.AgreementDocumentInclude;
type AgreementRow = Prisma.AgreementDocumentGetPayload<{ include: typeof AGREEMENT_INCLUDE }>;

const LEASE_SORT = {
  endDate: (d: Prisma.SortOrder) => ({ endDate: d }),
  daysToExpiry: (d: Prisma.SortOrder) => ({ endDate: d }),
  startDate: (d: Prisma.SortOrder) => ({ startDate: d }),
  unitNo: (d: Prisma.SortOrder) => ({ unit: { unitNo: d } }),
  tenantName: (d: Prisma.SortOrder) => ({ tenant: { fullName: d } }),
  monthlyRentCents: (d: Prisma.SortOrder) => ({ monthlyRent: d }),
  depositCents: (d: Prisma.SortOrder) => ({ deposit: d }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  createdAt: (d: Prisma.SortOrder) => ({ createdAt: d }),
  dueDay: (d: Prisma.SortOrder) => ({ dueDay: d }),
};

const AGREEMENT_RULES = {
  accept: ['pdf', 'image'] as ('pdf' | 'image')[],
  missingMessage: 'Attach the signed agreement',
  wrongTypeMessage: 'Upload a PDF or a photo of the agreement',
  wrongTypeField: 'Choose a PDF, JPG or PNG file',
};

@Injectable()
export class LeasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly files: FilesService,
  ) {}

  toLease(row: LeaseRow): Lease {
    const today = this.clock.today();
    return {
      id: row.id,
      unitId: row.unitId,
      unitNo: row.unit.unitNo,
      tenantId: row.tenantId,
      tenantName: row.tenant.fullName,
      startDate: isoDate(row.startDate),
      endDate: isoDate(row.endDate),
      monthlyRentCents: toCents(row.monthlyRent),
      initialRentCents: toCents(row.initialRent),
      depositCents: toCents(row.deposit),
      dueDay: row.dueDay,
      status: reportedLeaseStatus(row.status, row.endDate, today),
      nextRevisionDate: isoDate(row.nextRevisionDate),
      rentIncreaseBps: row.rentIncreaseBps,
      moveOutDate: isoDateOrNull(row.moveOutDate),
      daysToExpiry: daysToExpiry(row.endDate, today),
      hasAgreement: row._count.agreements > 0,
      createdAt: isoDateTime(row.createdAt),
    };
  }

  toAgreement(row: AgreementRow): AgreementDocument {
    return {
      id: row.id,
      leaseId: row.leaseId,
      version: row.version,
      file: this.files.toRef(row.file),
      notes: row.notes,
      uploadedById: row.uploadedById,
      uploadedByName: row.uploadedBy.name,
      uploadedAt: isoDateTime(row.uploadedAt),
    };
  }

  async list(query: LeaseFiltersDto, user: AuthUser): Promise<Paginated<Lease>> {
    const today = this.clock.today();
    const todayDb = dbDate(today);
    const search = query.search;
    const and: Prisma.LeaseWhereInput[] = [];
    if (user.role === 'TENANT') and.push({ tenantId: user.tenantId ?? '' });
    if (query.status) and.push(leaseStatusWhere(query.status, todayDb));
    if (query.tenantId) and.push({ tenantId: query.tenantId });
    if (query.unitId) and.push({ unitId: query.unitId });
    if (query.expiringWithinDays !== undefined) {
      and.push({ status: 'ACTIVE', endDate: { gte: todayDb, lte: dbDate(addDays(today, query.expiringWithinDays)) } });
    }
    if (search) {
      and.push({
        OR: [
          { unit: { unitNo: { contains: search, mode: 'insensitive' } } },
          { tenant: { fullName: { contains: search, mode: 'insensitive' } } },
        ],
      });
    }
    const where: Prisma.LeaseWhereInput = and.length ? { AND: and } : {};
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.lease.findMany({
        where,
        include: LEASE_INCLUDE,
        orderBy: orderByFor<Prisma.LeaseOrderByWithRelationInput>(query.sort, LEASE_SORT, 'endDate'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.lease.count({ where }),
    ]);
    return toPaginated(rows.map((r) => this.toLease(r)), total, window);
  }

  /** 404 for an unknown lease, 403 for a tenant asking about someone else's (handover 2.6). */
  async assertAccess(id: string, user: AuthUser, db: Db = this.prisma): Promise<void> {
    const row = await db.lease.findUnique({ where: { id }, select: { tenantId: true } });
    if (!row) throw Errors.notFound('Lease');
    if (user.role === 'TENANT' && row.tenantId !== user.tenantId) throw Errors.forbidden();
  }

  async get(id: string, user: AuthUser): Promise<Lease> {
    await this.assertAccess(id, user);
    return this.toLease(await this.prisma.lease.findUniqueOrThrow({ where: { id }, include: LEASE_INCLUDE }));
  }

  async create(body: CreateLeaseDto): Promise<Lease> {
    if (body.endDate <= body.startDate) {
      throw Errors.invalid('The end date must be after the start date', { endDate: ['Choose a later date'] });
    }
    return this.prisma.$transaction(async (tx) => {
      // Lock the unit row so two people cannot lease it at the same moment.
      await tx.$queryRaw`SELECT id FROM "Unit" WHERE id = ${body.unitId}::uuid FOR UPDATE`;
      const unit = await tx.unit.findUnique({ where: { id: body.unitId } });
      if (!unit) throw Errors.field('unitId', 'Choose a unit');
      const tenant = await tx.tenant.findUnique({ where: { id: body.tenantId } });
      if (!tenant) throw Errors.field('tenantId', 'Choose a tenant');
      const live = await tx.lease.count({ where: { unitId: unit.id, status: { in: LIVE_LEASE_STATUSES } } });
      if (live > 0) throw Errors.conflict(`Unit ${unit.unitNo} already has a live lease`);
      if (unit.status === 'MAINTENANCE') throw Errors.conflict(`Unit ${unit.unitNo} is under maintenance`);

      const rent = fromCents(body.monthlyRentCents);
      const row = await tx.lease.create({
        data: {
          unitId: unit.id,
          tenantId: tenant.id,
          startDate: dbDate(body.startDate),
          endDate: dbDate(body.endDate),
          monthlyRent: rent,
          initialRent: rent,
          deposit: fromCents(body.depositCents),
          dueDay: body.dueDay,
          status: 'ACTIVE',
          nextRevisionDate: dbDate(addMonths(body.startDate, 12)),
          rentIncreaseBps: body.rentIncreaseBps ?? null,
        },
        include: LEASE_INCLUDE,
      });
      await tx.unit.update({ where: { id: unit.id }, data: { status: 'OCCUPIED' } });
      await tx.tenant.update({ where: { id: tenant.id }, data: { status: 'ACTIVE' } });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Lease',
        entityId: row.id,
        after: { unitNo: unit.unitNo, tenant: tenant.fullName, ...body },
      });
      return this.toLease(row);
    });
  }

  async update(id: string, body: UpdateLeaseDto): Promise<Lease> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.lease.findUnique({ where: { id }, include: LEASE_INCLUDE });
      if (!before) throw Errors.notFound('Lease');
      if (body.endDate && body.endDate <= isoDate(before.startDate)) {
        throw Errors.invalid('The end date must be after the start date', { endDate: ['Choose a later date'] });
      }
      const row = await tx.lease.update({
        where: { id },
        data: {
          ...(body.endDate !== undefined ? { endDate: dbDate(body.endDate) } : {}),
          ...(body.dueDay !== undefined ? { dueDay: body.dueDay } : {}),
          ...(body.depositCents !== undefined ? { deposit: fromCents(body.depositCents) } : {}),
          ...(body.rentIncreaseBps !== undefined ? { rentIncreaseBps: body.rentIncreaseBps } : {}),
        },
        include: LEASE_INCLUDE,
      });
      const old = this.toLease(before);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Lease',
        entityId: id,
        before: { endDate: old.endDate, dueDay: old.dueDay, depositCents: old.depositCents, rentIncreaseBps: old.rentIncreaseBps },
        after: body,
      });
      return this.toLease(row);
    });
  }

  async renew(id: string, body: RenewLeaseDto): Promise<Lease> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Lease" WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.lease.findUnique({ where: { id }, include: LEASE_INCLUDE });
      if (!before) throw Errors.notFound('Lease');
      const old = this.toLease(before);
      if (old.status !== 'ACTIVE' && old.status !== 'EXPIRED') {
        throw Errors.conflict('Only an active or expired lease can be renewed');
      }
      if (body.endDate <= old.endDate) {
        throw Errors.invalid('The new end date must be after the current end date', { endDate: ['Choose a later date'] });
      }
      const row = await tx.lease.update({
        where: { id },
        data: {
          endDate: dbDate(body.endDate),
          status: 'ACTIVE',
          ...(body.monthlyRentCents !== undefined ? { monthlyRent: fromCents(body.monthlyRentCents) } : {}),
        },
        include: LEASE_INCLUDE,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Lease',
        entityId: id,
        before: { endDate: old.endDate, monthlyRentCents: old.monthlyRentCents },
        after: { renewedTo: body.endDate, monthlyRentCents: body.monthlyRentCents ?? old.monthlyRentCents },
      });
      return this.toLease(row);
    });
  }

  /** Starts the move out: lease MOVE_OUT, unit MOVING_OUT until the settlement closes (D24). */
  async terminate(id: string, body: TerminateLeaseDto): Promise<Lease> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Lease" WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.lease.findUnique({ where: { id }, include: LEASE_INCLUDE });
      if (!before) throw Errors.notFound('Lease');
      const old = this.toLease(before);
      if (old.status !== 'ACTIVE' && old.status !== 'EXPIRED') throw Errors.conflict('Only an active lease can move out');
      const row = await tx.lease.update({
        where: { id },
        data: { status: 'MOVE_OUT', moveOutDate: dbDate(body.moveOutDate) },
        include: LEASE_INCLUDE,
      });
      await tx.unit.update({ where: { id: before.unitId }, data: { status: 'MOVING_OUT' } });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Lease',
        entityId: id,
        before: { status: old.status },
        after: { status: 'MOVE_OUT', moveOutDate: body.moveOutDate, reason: body.reason },
      });
      return this.toLease(row);
    });
  }

  // Agreements ---------------------------------------------------------------

  async agreements(leaseId: string, user: AuthUser): Promise<AgreementDocument[]> {
    await this.assertAccess(leaseId, user);
    const rows = await this.prisma.agreementDocument.findMany({
      where: { leaseId },
      include: AGREEMENT_INCLUDE,
      orderBy: { version: 'desc' },
    });
    return rows.map((r) => this.toAgreement(r));
  }

  async uploadAgreement(leaseId: string, file: UploadedFileLike | undefined, notes: string | undefined, user: AuthUser): Promise<AgreementDocument> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Lease" WHERE id = ${leaseId}::uuid FOR UPDATE`;
      const lease = await tx.lease.findUnique({ where: { id: leaseId }, select: { id: true } });
      if (!lease) throw Errors.notFound('Lease');
      const stored = await this.files.store(tx, file, AGREEMENT_RULES, user.id);
      const last = await tx.agreementDocument.aggregate({ where: { leaseId }, _max: { version: true } });
      const version = (last._max.version ?? 0) + 1;
      const row = await tx.agreementDocument.create({
        data: { leaseId, version, fileId: stored.id, notes: notes || null, uploadedById: user.id },
        include: AGREEMENT_INCLUDE,
      });
      await this.audit.record(tx, { action: 'CREATE', entity: 'AgreementDocument', entityId: row.id, after: { leaseId, version } });
      return this.toAgreement(row);
    });
  }

  async agreementFile(leaseId: string, agreementId: string, user: AuthUser): Promise<{ name: string; contentType: string; bytes: Buffer }> {
    await this.assertAccess(leaseId, user);
    const agreement = await this.prisma.agreementDocument.findUnique({ where: { id: agreementId }, select: { leaseId: true, fileId: true } });
    if (!agreement) throw Errors.notFound('Agreement');
    if (agreement.leaseId !== leaseId) throw Errors.forbidden();
    const { file, bytes } = await this.files.read(agreement.fileId);
    return { name: file.name, contentType: file.contentType, bytes };
  }
}
