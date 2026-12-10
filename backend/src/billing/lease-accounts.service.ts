import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { LeaseBalance, LedgerEntry, OutstandingCharge, Paginated } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { ClockService } from '../common/time/clock.service';
import { PrismaService } from '../prisma/prisma.service';
import { assertLeaseAccess, momentRange } from './access';
import { BillingEngine } from './billing-engine';
import type { LedgerFiltersDto } from './billing.dto';
import { toLedgerEntry } from './billing.mappers';

const LEDGER_SORT = {
  createdAt: (d: Prisma.SortOrder) => [{ createdAt: d }, { seq: d }],
  seq: (d: Prisma.SortOrder) => ({ seq: d }),
};

/** What a lease owes: balance, payable charges and the ledger (handover 3.5 and 4.6). */
@Injectable()
export class LeaseAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: BillingEngine,
    private readonly clock: ClockService,
  ) {}

  async balance(leaseId: string, user: AuthUser): Promise<LeaseBalance> {
    await assertLeaseAccess(this.prisma, leaseId, user);
    return this.engine.leaseBalance(this.prisma, leaseId, this.clock.today());
  }

  async outstandingCharges(leaseId: string, user: AuthUser): Promise<OutstandingCharge[]> {
    await assertLeaseAccess(this.prisma, leaseId, user);
    const charges = await this.engine.outstandingCharges(this.prisma, leaseId);
    return charges.map((c) => ({
      kind: c.kind,
      targetType: c.targetType,
      invoiceId: c.targetType === 'INVOICE' ? c.id : null,
      penaltyId: c.targetType === 'PENALTY' ? c.id : null,
      label: c.label,
      date: c.date,
      outstandingCents: c.outstandingCents,
    }));
  }

  async ledger(leaseId: string, query: LedgerFiltersDto, user: AuthUser): Promise<Paginated<LedgerEntry>> {
    await assertLeaseAccess(this.prisma, leaseId, user);
    const range = momentRange(query.from, query.to);
    const where: Prisma.LedgerEntryWhereInput = { leaseId, ...(range ? { createdAt: range } : {}) };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.ledgerEntry.findMany({
        where,
        orderBy: orderByFor<Prisma.LedgerEntryOrderByWithRelationInput>(query.sort, LEDGER_SORT, '-createdAt'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.ledgerEntry.count({ where }),
    ]);
    return toPaginated(rows.map(toLedgerEntry), total, window);
  }
}
