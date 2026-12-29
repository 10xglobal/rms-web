import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  ActivityItem,
  DashboardSummary,
  ExpiringLease,
  OverdueTenant,
} from '../contract/types';
import { PAYMENT_INCLUDE, toPayment } from '../billing/billing.mappers';
import { formatLkr, toCents } from '../common/money/money';
import { ClockService } from '../common/time/clock.service';
import {
  addDays,
  addPeriods,
  dbDate,
  diffDays,
  firstOfMonth,
  isMonth,
  isoDate,
  isoDateTime,
  lastOfMonth,
  type Month,
  monthOf,
  startOfColomboDay,
} from '../common/time/dates';
import { LIVE_LEASE_STATUSES } from '../leases/lease-status';
import { JOB_INCLUDE, PRIORITY_RANK, toMaintenanceJob } from '../maintenance/maintenance.mappers';
import { PrismaService } from '../prisma/prisma.service';
import { billedByMonth, collectedByMonth, expensesByMonth, incomeByMonth } from '../reports/figures';

const MAX_MONTHS = 36;

function monthsBetween(from: Month, to: Month): number {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

/** Range rules of 4.11: default the 12 months ending this month, swapped if reversed, at most 36. */
export function dashboardRange(today: string, from?: string, to?: string): { from: Month; to: Month } {
  const current = monthOf(today);
  let end = to && isMonth(to) ? to : current;
  let start = from && isMonth(from) ? from : addPeriods(end, -11);
  if (start > end) [start, end] = [end, start];
  const count = Math.min(MAX_MONTHS, monthsBetween(start, end) + 1);
  return { from: addPeriods(end, -(count - 1)), to: end };
}

const ACTIVITY_METHOD = (method: string) => method.replace(/_/g, ' ').toLowerCase();

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async summary(query: { from?: string; to?: string }): Promise<DashboardSummary> {
    const today = this.clock.today();
    const todayDb = dbDate(today);
    const month = monthOf(today);
    const range = dashboardRange(today, query.from, query.to);
    const months = Array.from({ length: monthsBetween(range.from, range.to) + 1 }, (_, i) => addPeriods(range.from, i));
    const live: Prisma.LeaseWhereInput = { status: { in: LIVE_LEASE_STATUSES } };
    const openJobs: Prisma.MaintenanceJobWhereInput = { status: { notIn: ['COMPLETED', 'CANCELLED'] } };

    const [
      unitCounts,
      billedNow,
      collectedNow,
      billed,
      collected,
      income,
      expenses,
      openInvoices,
      unpaidPenalties,
      penaltiesThisMonth,
      expiring,
      openJobRows,
      recentPaymentRows,
    ] = await Promise.all([
      this.prisma.unit.groupBy({ by: ['status'], _count: { _all: true } }),
      billedByMonth(this.prisma, month, month),
      collectedByMonth(this.prisma, month, month),
      billedByMonth(this.prisma, range.from, range.to),
      collectedByMonth(this.prisma, range.from, range.to),
      incomeByMonth(this.prisma, range.from, range.to),
      expensesByMonth(this.prisma, range.from, range.to),
      this.prisma.invoice.findMany({
        where: { status: { notIn: ['VOID', 'PAID'] } },
        select: {
          leaseId: true,
          type: true,
          amount: true,
          paid: true,
          dueDate: true,
          lease: { select: { status: true, tenantId: true, unit: { select: { unitNo: true } }, tenant: { select: { fullName: true } } } },
        },
      }),
      this.prisma.penalty.findMany({
        where: { status: { in: ['ACCRUED', 'PARTLY_PAID'] }, lease: live },
        select: { leaseId: true, amount: true, paid: true },
      }),
      this.prisma.penalty.aggregate({
        where: { status: { not: 'WAIVED' }, date: { gte: dbDate(firstOfMonth(month)), lte: dbDate(lastOfMonth(month)) } },
        _sum: { amount: true },
      }),
      this.prisma.lease.findMany({
        where: { status: 'ACTIVE', endDate: { gte: todayDb, lte: dbDate(addDays(today, 90)) } },
        select: { id: true, endDate: true, unit: { select: { unitNo: true } }, tenant: { select: { fullName: true } } },
        orderBy: [{ endDate: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.maintenanceJob.findMany({ where: openJobs, include: JOB_INCLUDE }),
      this.prisma.payment.findMany({
        where: {
          method: { not: 'DEPOSIT_ADJUSTMENT' },
          paidAt: { gte: startOfColomboDay(firstOfMonth(range.from)), lt: startOfColomboDay(addDays(lastOfMonth(range.to), 1)) },
        },
        include: PAYMENT_INCLUDE,
        orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
        take: 5,
      }),
    ]);

    // Units ------------------------------------------------------------------
    const count = (status: string) => unitCounts.find((u) => u.status === status)?._count._all ?? 0;
    const total = unitCounts.reduce((sum, u) => sum + u._count._all, 0);
    const occupied = count('OCCUPIED') + count('MOVING_OUT');

    // Outstanding ----------------------------------------------------------------
    const isLive = (status: string) => (LIVE_LEASE_STATUSES as string[]).includes(status);
    let outstandingTotal = 0;
    let overdueCents = 0;
    let overdueInvoiceCount = 0;
    const overdueByLease = new Map<string, OverdueTenant>();
    for (const inv of openInvoices) {
      const balance = toCents(inv.amount) - toCents(inv.paid);
      if (balance <= 0) continue;
      if (isLive(inv.lease.status)) outstandingTotal += balance;
      const dueDate = isoDate(inv.dueDate);
      const overdue = dueDate < today && inv.type !== 'PENALTY';
      if (!overdue) continue;
      overdueCents += balance;
      overdueInvoiceCount++;
      if (!isLive(inv.lease.status)) continue;
      const row = overdueByLease.get(inv.leaseId) ?? {
        leaseId: inv.leaseId,
        tenantId: inv.lease.tenantId,
        tenantName: inv.lease.tenant.fullName,
        unitNo: inv.lease.unit.unitNo,
        overdueCents: 0,
        overdueInvoiceCount: 0,
        oldestDueDate: dueDate,
        daysOverdue: 0,
      };
      row.overdueCents += balance;
      row.overdueInvoiceCount++;
      if (dueDate < row.oldestDueDate) row.oldestDueDate = dueDate;
      overdueByLease.set(inv.leaseId, row);
    }
    let penaltiesCents = 0;
    const penaltiesByLease = new Map<string, number>();
    for (const p of unpaidPenalties) {
      const due = toCents(p.amount) - toCents(p.paid);
      if (due <= 0) continue;
      penaltiesCents += due;
      penaltiesByLease.set(p.leaseId, (penaltiesByLease.get(p.leaseId) ?? 0) + due);
    }
    outstandingTotal += penaltiesCents;
    const topOverdueTenants = [...overdueByLease.values()]
      .map((row) => ({
        ...row,
        overdueCents: row.overdueCents + (penaltiesByLease.get(row.leaseId) ?? 0),
        daysOverdue: diffDays(today, row.oldestDueDate),
      }))
      .sort((a, b) => b.overdueCents - a.overdueCents || a.unitNo.localeCompare(b.unitNo))
      .slice(0, 5);

    // Collections ------------------------------------------------------------------
    const billedCents = billedNow.get(month) ?? 0;
    const collectedCents = collectedNow.get(month) ?? 0;

    // Expiring leases ----------------------------------------------------------------
    const expiringRows: ExpiringLease[] = expiring.map((l) => ({
      leaseId: l.id,
      unitNo: l.unit.unitNo,
      tenantName: l.tenant.fullName,
      endDate: isoDate(l.endDate),
      daysToExpiry: diffDays(isoDate(l.endDate), today),
    }));
    const within = (days: number) => expiringRows.filter((l) => l.daysToExpiry <= days).length;

    // Maintenance ----------------------------------------------------------------------
    const openMaintenance = openJobRows
      .sort(
        (a, b) =>
          PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.reportedAt.getTime() - b.reportedAt.getTime(),
      )
      .slice(0, 5)
      .map(toMaintenanceJob);

    return {
      asOf: isoDateTime(this.clock.now()),
      range,
      units: {
        total,
        occupied,
        vacant: count('VACANT'),
        maintenance: count('MAINTENANCE'),
        occupancyPct: total === 0 ? 0 : Math.round((occupied * 100) / total),
      },
      collections: {
        month,
        billedCents,
        collectedCents,
        collectionRatePct: billedCents === 0 ? 0 : Math.min(100, Math.round((collectedCents * 100) / billedCents)),
      },
      outstanding: {
        totalCents: outstandingTotal,
        overdueCents,
        penaltiesCents,
        penaltiesThisMonthCents: toCents(penaltiesThisMonth._sum.amount),
        overdueInvoiceCount,
      },
      expiringLeases: {
        within30: within(30),
        within60: within(60),
        within90: within(90),
        upcoming: expiringRows.slice(0, 10),
      },
      openMaintenanceJobs: openJobRows.length,
      openMaintenance,
      monthlyCollections: months.map((m) => ({ month: m, billedCents: billed.get(m) ?? 0, collectedCents: collected.get(m) ?? 0 })),
      monthlyIncomeExpense: months.map((m) => ({
        month: m,
        incomeCents: income.get(m)?.totalCents ?? 0,
        expensesCents: expenses.get(m) ?? 0,
      })),
      topOverdueTenants,
      recentPayments: recentPaymentRows.map(toPayment),
      recentActivity: await this.recentActivity(),
    };
  }

  /** Newest first, at most 8: payments, maintenance, rent revisions, approved settlements. */
  private async recentActivity(): Promise<ActivityItem[]> {
    const [payments, jobs, revisions, settlements] = await Promise.all([
      this.prisma.payment.findMany({
        where: { method: { not: 'DEPOSIT_ADJUSTMENT' }, status: 'POSTED' },
        select: { id: true, amount: true, method: true, paidAt: true, lease: { select: { unit: { select: { unitNo: true } } } } },
        orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
        take: 8,
      }),
      this.prisma.maintenanceJob.findMany({
        select: { id: true, title: true, status: true, reportedAt: true, completedAt: true, unit: { select: { unitNo: true } } },
        orderBy: [{ reportedAt: 'desc' }, { id: 'desc' }],
        take: 6,
      }),
      this.prisma.rentRevision.findMany({
        select: { id: true, newRent: true, createdAt: true, lease: { select: { unit: { select: { unitNo: true } } } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 4,
      }),
      this.prisma.depositSettlement.findMany({
        where: { approvedAt: { not: null } },
        select: {
          id: true,
          approvedAt: true,
          lease: { select: { unit: { select: { unitNo: true } }, tenant: { select: { fullName: true } } } },
        },
        orderBy: [{ approvedAt: 'desc' }, { id: 'desc' }],
        take: 4,
      }),
    ]);
    const items: (ActivityItem & { sortAt: number })[] = [
      ...payments.map((p) => ({
        id: `act_${p.id}`,
        title: 'Payment received',
        description: `${p.lease.unit.unitNo} paid ${formatLkr(toCents(p.amount))} by ${ACTIVITY_METHOD(p.method)}`,
        at: isoDateTime(p.paidAt),
        tone: 'green' as const,
        sortAt: p.paidAt.getTime(),
      })),
      ...jobs.map((j) => {
        const done = j.status === 'COMPLETED';
        const at = done && j.completedAt ? j.completedAt : j.reportedAt;
        return {
          id: `act_${j.id}`,
          title: done ? 'Maintenance completed' : 'Maintenance request',
          description: `${j.unit.unitNo}: ${j.title}`,
          at: isoDateTime(at),
          tone: done ? ('teal' as const) : ('orange' as const),
          sortAt: at.getTime(),
        };
      }),
      ...revisions.map((r) => ({
        id: `act_${r.id}`,
        title: 'Rent revised',
        description: `${r.lease.unit.unitNo} rent raised to ${formatLkr(toCents(r.newRent))}`,
        at: isoDateTime(r.createdAt),
        tone: 'purple' as const,
        sortAt: r.createdAt.getTime(),
      })),
      ...settlements.map((s) => ({
        id: `act_${s.id}`,
        title: 'Settlement approved',
        description: `${s.lease.unit.unitNo} ${s.lease.tenant.fullName}`,
        at: isoDateTime(s.approvedAt ?? new Date(0)),
        tone: 'blue' as const,
        sortAt: s.approvedAt?.getTime() ?? 0,
      })),
    ];
    return items
      .sort((a, b) => b.sortAt - a.sortAt)
      .slice(0, 8)
      .map(({ sortAt, ...item }) => {
        void sortAt;
        return item;
      });
  }
}
