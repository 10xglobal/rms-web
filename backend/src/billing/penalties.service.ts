import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Paginated, Penalty } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { ClockService } from '../common/time/clock.service';
import { dbDate } from '../common/time/dates';
import { PrismaService } from '../prisma/prisma.service';
import { ownLeases } from './access';
import { BillingEngine } from './billing-engine';
import type { PenaltyFiltersDto } from './billing.dto';
import { PENALTY_INCLUDE, toPenalty } from './billing.mappers';

const PENALTY_SORT = {
  date: (d: Prisma.SortOrder) => ({ date: d }),
  amountCents: (d: Prisma.SortOrder) => ({ amount: d }),
  paidCents: (d: Prisma.SortOrder) => ({ paid: d }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  invoiceNumber: (d: Prisma.SortOrder) => ({ invoice: { number: d } }),
  unitNo: (d: Prisma.SortOrder) => ({ lease: { unit: { unitNo: d } } }),
  tenantName: (d: Prisma.SortOrder) => ({ lease: { tenant: { fullName: d } } }),
};

@Injectable()
export class PenaltiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: BillingEngine,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  async list(query: PenaltyFiltersDto, user: AuthUser): Promise<Paginated<Penalty>> {
    const and: Prisma.PenaltyWhereInput[] = [];
    const own = ownLeases(user);
    if (own) and.push({ lease: own });
    if (query.leaseId) and.push({ leaseId: query.leaseId });
    if (query.tenantId) and.push({ lease: { tenantId: query.tenantId } });
    if (query.invoiceId) and.push({ invoiceId: query.invoiceId });
    if (query.status) and.push({ status: query.status });
    if (query.from) and.push({ date: { gte: dbDate(query.from) } });
    if (query.to) and.push({ date: { lte: dbDate(query.to) } });
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({
        OR: [
          { invoice: { number: contains } },
          { lease: { unit: { unitNo: contains } } },
          { lease: { tenant: { fullName: contains } } },
        ],
      });
    }
    const where: Prisma.PenaltyWhereInput = and.length ? { AND: and } : {};
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.penalty.findMany({
        where,
        include: PENALTY_INCLUDE,
        orderBy: orderByFor<Prisma.PenaltyOrderByWithRelationInput>(query.sort, PENALTY_SORT, '-date'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.penalty.count({ where }),
    ]);
    return toPaginated(rows.map(toPenalty), total, window);
  }

  async get(id: string, user: AuthUser): Promise<Penalty> {
    const row = await this.prisma.penalty.findUnique({ where: { id }, include: PENALTY_INCLUDE });
    if (!row) throw Errors.notFound('Penalty');
    if (user.role === 'TENANT' && row.lease.tenantId !== user.tenantId) throw Errors.forbidden();
    return toPenalty(row);
  }

  /** SA only (4.3): the unpaid part is credited on the ledger, the reason is audited. */
  async waive(id: string, reason: string, user: AuthUser): Promise<Penalty> {
    await this.prisma.$transaction(async (tx) => {
      await this.engine.waivePenalty(tx, id, reason, { id: user.id, name: user.name }, this.clock.now());
      await this.audit.record(tx, { action: 'WAIVE', entity: 'Penalty', entityId: id, after: { reason } });
    });
    return toPenalty(await this.prisma.penalty.findUniqueOrThrow({ where: { id }, include: PENALTY_INCLUDE }));
  }
}
