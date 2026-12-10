import { Injectable } from '@nestjs/common';
import type {
  ArrearsReport,
  ArrearsRow,
  IncomeExpenseReport,
  Lease,
  OccupancyReport,
  ProfitLossReport,
  TenantStatementReport,
} from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { BillingEngine } from '../billing/billing-engine';
import { toLedgerEntry } from '../billing/billing.mappers';
import { Errors } from '../common/errors/api-error';
import { type Cents, formatLkr, toCents } from '../common/money/money';
import { ClockService } from '../common/time/clock.service';
import {
  addDays,
  addMonths,
  addPeriods,
  dbDate,
  diffDays,
  firstOfMonth,
  formatDisplayDate,
  type IsoDate,
  isoDate,
  lastOfMonth,
  type Month,
  monthOf,
  startOfColomboDay,
} from '../common/time/dates';
import { DocumentsService } from '../documents/documents.service';
import { FilesService } from '../files/files.service';
import { LIVE_LEASE_STATUSES } from '../leases/lease-status';
import { LEASE_INCLUDE, LeasesService } from '../leases/leases.service';
import { Notifier } from '../notifications/notifier';
import { PrismaService } from '../prisma/prisma.service';
import { TENANT_INCLUDE, toTenant } from '../tenants/tenants.service';
import { expensesByMonth, incomeByMonth } from './figures';
import type { ReportDocument } from './report-file';

type CategoryTotal = { categoryId: string; categoryName: string; amountCents: Cents };

const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part * 100) / whole));
const blockOf = (unitNo: string) => unitNo.split('-')[0];
const monthLabel = (month: Month) => formatDisplayDate(firstOfMonth(month)).slice(3);

/** The reports of handover 4.11, as JSON and as PDF and Excel documents. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly leases: LeasesService,
    private readonly billing: BillingEngine,
    private readonly files: FilesService,
    private readonly notifier: Notifier,
  ) {}

  // Tenant statement -------------------------------------------------------------

  /** 404 for an unknown lease, 403 for a tenant asking about someone else's. */
  async tenantStatement(query: { leaseId: string; from?: IsoDate; to?: IsoDate }, user: AuthUser): Promise<TenantStatementReport> {
    const lease = await this.leases.get(query.leaseId, user);
    return this.statementFor(lease, query.from, query.to);
  }

  /**
   * Ledger rows between `from` and `to` (Colombo days, inclusive). Defaults: from the later of the
   * lease start and 12 months ago, to today. The opening balance is the last row before `from`.
   */
  async statementFor(lease: Lease, from?: IsoDate, to?: IsoDate): Promise<TenantStatementReport> {
    const today = this.clock.today();
    const yearAgo = addMonths(today, -12);
    const start = from ?? (lease.startDate > yearAgo ? lease.startDate : yearAgo);
    const end = to ?? today;
    if (start > end) throw Errors.invalid('The start date must be on or before the end date', { from: ['Choose a date on or before the end date'] });
    const lower = startOfColomboDay(start);
    const upper = startOfColomboDay(addDays(end, 1));
    const [tenant, before, rows] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({ where: { id: lease.tenantId }, include: TENANT_INCLUDE }),
      this.prisma.ledgerEntry.findFirst({ where: { leaseId: lease.id, createdAt: { lt: lower } }, orderBy: { seq: 'desc' } }),
      this.prisma.ledgerEntry.findMany({ where: { leaseId: lease.id, createdAt: { gte: lower, lt: upper } }, orderBy: { seq: 'asc' } }),
    ]);
    const entries = rows.map(toLedgerEntry);
    const openingBalanceCents = before ? toCents(before.balanceAfter) : 0;
    const totalChargesCents = entries.reduce((sum, e) => sum + e.debitCents, 0);
    const totalPaymentsCents = entries.reduce((sum, e) => sum + e.creditCents, 0);
    return {
      lease,
      tenant: toTenant(tenant),
      from: start,
      to: end,
      openingBalanceCents,
      totalChargesCents,
      totalPaymentsCents,
      closingBalanceCents: openingBalanceCents + totalChargesCents - totalPaymentsCents,
      entries,
    };
  }

  statementDocument(report: TenantStatementReport): ReportDocument {
    const { lease } = report;
    const date = (iso: string) => formatDisplayDate(iso.slice(0, 10));
    return {
      title: `Statement: unit ${lease.unitNo}, ${lease.tenantName}`,
      filename: `statement-${lease.unitNo}`,
      lines: [
        `Period ${formatDisplayDate(report.from)} to ${formatDisplayDate(report.to)}`,
        `Opening balance ${formatLkr(report.openingBalanceCents)}`,
        '',
        ...report.entries.map((e) => {
          const amount = e.debitCents ? formatLkr(e.debitCents) : `-${formatLkr(e.creditCents)}`;
          return `${date(e.createdAt)}   ${e.description}   ${amount}   balance ${formatLkr(e.balanceAfterCents)}`;
        }),
        '',
        `Charges ${formatLkr(report.totalChargesCents)}   Payments ${formatLkr(report.totalPaymentsCents)}`,
        `Closing balance ${formatLkr(report.closingBalanceCents)}`,
      ],
      sheets: [
        {
          name: 'Statement',
          columns: [{ header: 'Date', width: 14 }, { header: 'Description', width: 48 }, { header: 'Debit', money: true }, { header: 'Credit', money: true }, { header: 'Balance', money: true }],
          rows: [
            [formatDisplayDate(report.from), 'Opening balance', null, null, report.openingBalanceCents],
            ...report.entries.map((e) => [date(e.createdAt), e.description, e.debitCents || null, e.creditCents || null, e.balanceAfterCents]),
            [formatDisplayDate(report.to), 'Closing balance', report.totalChargesCents, report.totalPaymentsCents, report.closingBalanceCents],
          ],
        },
      ],
    };
  }

  // Income and expense, profit and loss -------------------------------------------------

  async incomeExpense(month: Month): Promise<IncomeExpenseReport> {
    const [income, expensesByCategory] = await Promise.all([
      incomeByMonth(this.prisma, month, month),
      this.expensesByCategory(firstOfMonth(month), lastOfMonth(month)),
    ]);
    const split = income.get(month) ?? { rentCents: 0, maintenanceCents: 0, penaltiesCents: 0, totalCents: 0 };
    const totalExpensesCents = expensesByCategory.reduce((sum, c) => sum + c.amountCents, 0);
    return { month, income: split, expensesByCategory, totalExpensesCents, netCents: split.totalCents - totalExpensesCents };
  }

  incomeExpenseDocument(report: IncomeExpenseReport): ReportDocument {
    const { income } = report;
    return {
      title: `Income and expenses: ${monthLabel(report.month)}`,
      filename: `income-expense-${report.month}`,
      lines: [
        'Income (cash received)',
        `   Rent ${formatLkr(income.rentCents)}`,
        `   Maintenance ${formatLkr(income.maintenanceCents)}`,
        `   Penalties ${formatLkr(income.penaltiesCents)}`,
        `   Total income ${formatLkr(income.totalCents)}`,
        '',
        'Expenses',
        ...report.expensesByCategory.map((c) => `   ${c.categoryName} ${formatLkr(c.amountCents)}`),
        `   Total expenses ${formatLkr(report.totalExpensesCents)}`,
        '',
        `Net ${formatLkr(report.netCents)}`,
      ],
      sheets: [
        {
          name: 'Income and expenses',
          columns: [{ header: 'Section', width: 12 }, { header: 'Item', width: 30 }, { header: 'Amount', money: true }],
          rows: [
            ['Income', 'Rent', income.rentCents],
            ['Income', 'Maintenance', income.maintenanceCents],
            ['Income', 'Penalties', income.penaltiesCents],
            ['Income', 'Total income', income.totalCents],
            ...report.expensesByCategory.map((c) => ['Expense', c.categoryName, c.amountCents]),
            ['Expense', 'Total expenses', report.totalExpensesCents],
            ['Net', 'Income minus expenses', report.netCents],
          ],
        },
      ],
    };
  }

  async profitLoss(year: number): Promise<ProfitLossReport> {
    const first = `${year}-01`;
    const last = `${year}-12`;
    const [income, expenses, expensesByCategory] = await Promise.all([
      incomeByMonth(this.prisma, first, last),
      expensesByMonth(this.prisma, first, last),
      this.expensesByCategory(`${year}-01-01`, `${year}-12-31`),
    ]);
    const months = Array.from({ length: 12 }, (_, i) => {
      const month = addPeriods(first, i);
      const incomeCents = income.get(month)?.totalCents ?? 0;
      const expensesCents = expenses.get(month) ?? 0;
      return { month, incomeCents, expensesCents, netCents: incomeCents - expensesCents };
    });
    const totalIncomeCents = months.reduce((sum, m) => sum + m.incomeCents, 0);
    const totalExpensesCents = months.reduce((sum, m) => sum + m.expensesCents, 0);
    return { year, months, totalIncomeCents, totalExpensesCents, netProfitCents: totalIncomeCents - totalExpensesCents, expensesByCategory };
  }

  profitLossDocument(report: ProfitLossReport): ReportDocument {
    return {
      title: `Profit and loss ${report.year}`,
      filename: `profit-loss-${report.year}`,
      lines: [
        ...report.months.map((m) => `${monthLabel(m.month)}   income ${formatLkr(m.incomeCents)}   expenses ${formatLkr(m.expensesCents)}   net ${formatLkr(m.netCents)}`),
        '',
        `Total income ${formatLkr(report.totalIncomeCents)}`,
        `Total expenses ${formatLkr(report.totalExpensesCents)}`,
        `Net profit ${formatLkr(report.netProfitCents)}`,
        '',
        'Expenses by category',
        ...report.expensesByCategory.map((c) => `   ${c.categoryName} ${formatLkr(c.amountCents)}`),
      ],
      sheets: [
        {
          name: 'By month',
          columns: [{ header: 'Month', width: 12 }, { header: 'Income', money: true }, { header: 'Expenses', money: true }, { header: 'Net', money: true }],
          rows: [
            ...report.months.map((m) => [monthLabel(m.month), m.incomeCents, m.expensesCents, m.netCents]),
            ['Total', report.totalIncomeCents, report.totalExpensesCents, report.netProfitCents],
          ],
        },
        {
          name: 'Expenses by category',
          columns: [{ header: 'Category', width: 30 }, { header: 'Amount', money: true }],
          rows: report.expensesByCategory.map((c) => [c.categoryName, c.amountCents]),
        },
      ],
    };
  }

  /** Expenses dated in [from, to] by category, largest first. */
  private async expensesByCategory(from: IsoDate, to: IsoDate): Promise<CategoryTotal[]> {
    const [sums, categories] = await Promise.all([
      this.prisma.expense.groupBy({ by: ['categoryId'], where: { date: { gte: dbDate(from), lte: dbDate(to) } }, _sum: { amount: true } }),
      this.prisma.expenseCategory.findMany({ select: { id: true, name: true } }),
    ]);
    const names = new Map(categories.map((c) => [c.id, c.name]));
    return sums
      .map((s) => ({ categoryId: s.categoryId, categoryName: names.get(s.categoryId) ?? 'Unknown', amountCents: toCents(s._sum.amount) }))
      .sort((a, b) => b.amountCents - a.amountCents || a.categoryName.localeCompare(b.categoryName));
  }

  // Arrears and occupancy -----------------------------------------------------------------

  /** Per live lease, unpaid charges bucketed by days past due, as of today. Largest first. */
  async arrears(): Promise<ArrearsReport> {
    const today = this.clock.today();
    const leases = await this.prisma.lease.findMany({
      where: { status: { in: LIVE_LEASE_STATUSES } },
      include: LEASE_INCLUDE,
      orderBy: { unit: { unitNo: 'asc' } },
    });
    const rows: ArrearsRow[] = [];
    for (const lease of leases) {
      const row: ArrearsRow = {
        leaseId: lease.id,
        tenantName: lease.tenant.fullName,
        unitNo: lease.unit.unitNo,
        currentCents: 0,
        days1to30Cents: 0,
        days31to60Cents: 0,
        days61PlusCents: 0,
        penaltiesCents: 0,
        totalCents: 0,
      };
      for (const charge of await this.billing.outstandingCharges(this.prisma, lease.id)) {
        if (charge.kind === 'PENALTY') {
          row.penaltiesCents += charge.outstandingCents;
          continue;
        }
        const late = diffDays(today, charge.date);
        if (late <= 0) row.currentCents += charge.outstandingCents;
        else if (late <= 30) row.days1to30Cents += charge.outstandingCents;
        else if (late <= 60) row.days31to60Cents += charge.outstandingCents;
        else row.days61PlusCents += charge.outstandingCents;
      }
      row.totalCents = row.currentCents + row.days1to30Cents + row.days31to60Cents + row.days61PlusCents + row.penaltiesCents;
      if (row.totalCents > 0) rows.push(row);
    }
    rows.sort((a, b) => b.totalCents - a.totalCents || a.unitNo.localeCompare(b.unitNo));
    return { asOf: today, rows, totalCents: rows.reduce((sum, r) => sum + r.totalCents, 0) };
  }

  arrearsDocument(report: ArrearsReport): ReportDocument {
    return {
      title: `Arrears as of ${formatDisplayDate(report.asOf)}`,
      filename: `arrears-${report.asOf}`,
      lines: [
        ...report.rows.map(
          (r) =>
            `${r.unitNo}  ${r.tenantName}   current ${formatLkr(r.currentCents)}   1-30 ${formatLkr(r.days1to30Cents)}   31-60 ${formatLkr(r.days31to60Cents)}   61+ ${formatLkr(r.days61PlusCents)}   penalties ${formatLkr(r.penaltiesCents)}   total ${formatLkr(r.totalCents)}`,
        ),
        '',
        `Total ${formatLkr(report.totalCents)}`,
      ],
      sheets: [
        {
          name: 'Arrears',
          columns: [
            { header: 'Unit', width: 10 },
            { header: 'Tenant', width: 30 },
            { header: 'Current', money: true },
            { header: '1 to 30 days', money: true },
            { header: '31 to 60 days', money: true },
            { header: '61+ days', money: true },
            { header: 'Penalties', money: true },
            { header: 'Total', money: true },
          ],
          rows: [
            ...report.rows.map((r) => [r.unitNo, r.tenantName, r.currentCents, r.days1to30Cents, r.days31to60Cents, r.days61PlusCents, r.penaltiesCents, r.totalCents]),
            ['Total', null, null, null, null, null, null, report.totalCents],
          ],
        },
      ],
    };
  }

  /** Units by status today (MOVING_OUT counts as occupied), by block, the units not let, 12 month trend. */
  async occupancy(): Promise<OccupancyReport> {
    const today = this.clock.today();
    const currentMonth = monthOf(today);
    const [units, leases] = await Promise.all([
      this.prisma.unit.findMany({ orderBy: { unitNo: 'asc' } }),
      this.prisma.lease.findMany({ where: { status: { not: 'DRAFT' } }, select: { unitId: true, status: true, startDate: true, endDate: true, moveOutDate: true } }),
    ]);
    const isLet = (status: string) => status === 'OCCUPIED' || status === 'MOVING_OUT';
    const occupiedUnits = units.filter((u) => isLet(u.status)).length;
    const blocks = [...new Set(units.map((u) => blockOf(u.unitNo)))].sort();
    const notLet = units
      .filter((u) => !isLet(u.status))
      .sort((a, b) => (a.status === b.status ? a.unitNo.localeCompare(b.unitNo) : a.status === 'VACANT' ? -1 : 1));
    const trend = Array.from({ length: 12 }, (_, i) => {
      const month = addPeriods(currentMonth, i - 11);
      let occupied = occupiedUnits;
      if (month !== currentMonth) {
        const end = lastOfMonth(month);
        occupied = new Set(
          leases
            .filter((l) => isoDate(l.startDate) <= end && (l.status === 'ACTIVE' || isoDate(l.moveOutDate ?? l.endDate) >= end))
            .map((l) => l.unitId),
        ).size;
      }
      return { month, occupiedUnits: occupied, occupancyPct: pct(occupied, units.length) };
    });
    return {
      asOf: today,
      totalUnits: units.length,
      occupiedUnits,
      vacantUnits: units.filter((u) => u.status === 'VACANT').length,
      maintenanceUnits: units.filter((u) => u.status === 'MAINTENANCE').length,
      occupancyPct: pct(occupiedUnits, units.length),
      potentialRentLostCents: notLet.reduce((sum, u) => sum + toCents(u.baseRent), 0),
      byBlock: blocks.map((block) => {
        const inBlock = units.filter((u) => blockOf(u.unitNo) === block);
        const occupied = inBlock.filter((u) => isLet(u.status)).length;
        return {
          block,
          totalUnits: inBlock.length,
          occupiedUnits: occupied,
          vacantUnits: inBlock.filter((u) => u.status === 'VACANT').length,
          maintenanceUnits: inBlock.filter((u) => u.status === 'MAINTENANCE').length,
          occupancyPct: pct(occupied, inBlock.length),
        };
      }),
      vacant: notLet.map((u) => ({
        unitId: u.id,
        unitNo: u.unitNo,
        type: u.type,
        floor: u.floor,
        status: u.status as 'VACANT' | 'MAINTENANCE',
        baseRentCents: toCents(u.baseRent),
      })),
      trend,
    };
  }

  occupancyDocument(report: OccupancyReport): ReportDocument {
    return {
      title: `Occupancy as of ${formatDisplayDate(report.asOf)}`,
      filename: `occupancy-${report.asOf}`,
      lines: [
        `Occupied ${report.occupiedUnits} of ${report.totalUnits} units (${report.occupancyPct}%)`,
        `Vacant ${report.vacantUnits}, under maintenance ${report.maintenanceUnits}`,
        `Rent not earned each month ${formatLkr(report.potentialRentLostCents)}`,
        '',
        ...report.byBlock.map((b) => `Block ${b.block}: ${b.occupiedUnits} of ${b.totalUnits} occupied (${b.occupancyPct}%)`),
        '',
        'Units not let',
        ...report.vacant.map((u) => `   ${u.unitNo}  ${u.status === 'VACANT' ? 'vacant' : 'under maintenance'}  ${formatLkr(u.baseRentCents)}`),
        '',
        'Last 12 months',
        ...report.trend.map((t) => `   ${monthLabel(t.month)}  ${t.occupiedUnits} units (${t.occupancyPct}%)`),
      ],
      sheets: [
        {
          name: 'By block',
          columns: [{ header: 'Block', width: 10 }, { header: 'Units' }, { header: 'Occupied' }, { header: 'Vacant' }, { header: 'Maintenance' }, { header: 'Occupancy %' }],
          rows: report.byBlock.map((b) => [b.block, b.totalUnits, b.occupiedUnits, b.vacantUnits, b.maintenanceUnits, b.occupancyPct]),
        },
        {
          name: 'Units not let',
          columns: [{ header: 'Unit', width: 10 }, { header: 'Status' }, { header: 'Type' }, { header: 'Floor' }, { header: 'Advertised rent', money: true }],
          rows: report.vacant.map((u) => [u.unitNo, u.status, u.type, u.floor, u.baseRentCents]),
        },
        {
          name: 'Trend',
          columns: [{ header: 'Month', width: 12 }, { header: 'Occupied units' }, { header: 'Occupancy %' }],
          rows: report.trend.map((t) => [monthLabel(t.month), t.occupiedUnits, t.occupancyPct]),
        },
      ],
    };
  }

  // Monthly statements job ----------------------------------------------------------------

  /**
   * Job `monthly-statements` (handover 5): the previous month's statement PDF for every live lease,
   * stored as a file and sent as MONTHLY_STATEMENT with a download link. A lease already sent for
   * the period is skipped, so a rerun never stores or sends twice.
   */
  async sendMonthlyStatements(date: IsoDate, at: Date): Promise<{ period: Month; statements: number }> {
    const period = addPeriods(monthOf(date), -1);
    const from = firstOfMonth(period);
    const to = lastOfMonth(period);
    const sendDate = firstOfMonth(monthOf(date));
    const rows = await this.prisma.lease.findMany({
      where: { status: { in: LIVE_LEASE_STATUSES }, startDate: { lte: dbDate(to) } },
      include: LEASE_INCLUDE,
      orderBy: { unit: { unitNo: 'asc' } },
    });
    let statements = 0;
    for (const row of rows) {
      const sent = await this.prisma.notification.count({
        where: { event: 'MONTHLY_STATEMENT', relatedType: 'LEASE', relatedId: row.id, dedupeKey: { endsWith: `:${sendDate}:${period}` } },
      });
      if (sent > 0) continue;
      const lease = this.leases.toLease(row);
      const report = await this.statementFor(lease, lease.startDate > from ? lease.startDate : from, to);
      const doc = this.statementDocument(report);
      const file = await this.files.storeBytes(this.prisma, await this.documents.pdf(doc.title, doc.lines), `${doc.filename}-${period}.pdf`, 'application/pdf', null);
      const created = await this.notifier.notifyTenant(this.prisma, {
        event: 'MONTHLY_STATEMENT',
        tenantId: lease.tenantId,
        vars: { unit_no: lease.unitNo },
        related: { type: 'LEASE', id: lease.id },
        date: sendDate,
        at,
        dedupeTag: period,
        emailFooter: `Statement for ${monthLabel(period)}: ${this.files.toRef(file).url}`,
      });
      if (created > 0) statements++;
    }
    return { period, statements };
  }
}
