import type {
  ActivityItem,
  ArrearsReport,
  ArrearsRow,
  Cents,
  DashboardSummary,
  IncomeExpenseReport,
  Id,
  IsoDate,
  MonthlyCollection,
  MonthlyIncomeExpense,
  OccupancyReport,
  OverdueTenant,
  ProfitLossReport,
  TenantStatementReport,
} from "@/lib/api/types";
import {
  addPeriods,
  dateOf,
  diffDays,
  firstOfMonth,
  lastOfMonth,
  monthOf,
  nowColombo,
} from "../util/dates";
import type { Db } from "./db";
import { leaseBalance, mustFind, syncInvoice } from "./engine";
import { formatMoney } from "@/lib/utils/money";

const LIVE = new Set(["ACTIVE", "MOVE_OUT", "EXPIRED"]);

/**
 * Refreshes fields that depend on the current date or on other records. Called before every
 * request so lists and details are always consistent.
 */
export function refresh(db: Db, today: IsoDate): void {
  for (const inv of db.invoices) syncInvoice(inv, today);
  const withAgreement = new Set(db.agreements.map((a) => a.leaseId));
  for (const lease of db.leases) {
    lease.daysToExpiry = diffDays(lease.endDate, today);
    lease.hasAgreement = withAgreement.has(lease.id);
    if (lease.status === "ACTIVE" && lease.daysToExpiry < 0) lease.status = "EXPIRED";
  }
  for (const unit of db.units) {
    const lease = db.leases.find((l) => l.unitId === unit.id && LIVE.has(l.status));
    unit.currentLeaseId = lease?.id ?? null;
    unit.currentTenantName = lease?.tenantName ?? null;
  }
  for (const tenant of db.tenants) {
    const lease = db.leases.find((l) => l.tenantId === tenant.id && LIVE.has(l.status));
    tenant.currentUnitNo = lease?.unitNo ?? null;
  }
  for (const property of db.properties) {
    property.totalUnits = db.units.filter((u) => u.propertyId === property.id).length;
  }
}

function billedInMonth(db: Db, month: string): Cents {
  return db.invoices
    .filter((i) => i.status !== "VOID" && i.type !== "PENALTY" && monthOf(i.dueDate) === month)
    .reduce((sum, i) => sum + i.amountCents, 0);
}

function collectedInMonth(db: Db, month: string): Cents {
  return db.payments
    .filter((p) => p.method !== "DEPOSIT_ADJUSTMENT" && monthOf(dateOf(p.paidAt)) === month)
    .reduce((sum, p) => sum + p.amountCents, 0);
}

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const PRIORITY_RANK = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 } as const;

export function dashboardSummary(
  db: Db,
  today: IsoDate,
  range: { from?: string | null; to?: string | null } = {},
): DashboardSummary {
  const month = monthOf(today);
  let to = range.to && MONTH_RE.test(range.to) ? range.to : month;
  let from = range.from && MONTH_RE.test(range.from) ? range.from : addPeriods(to, -11);
  if (from > to) [from, to] = [to, from];
  const monthCount = Math.min(36, diffMonths(to, from) + 1);
  from = addPeriods(to, -(monthCount - 1));
  const occupied = db.units.filter(isLet).length;
  const vacant = db.units.filter((u) => u.status === "VACANT").length;
  const maintenance = db.units.filter((u) => u.status === "MAINTENANCE").length;
  const total = db.units.length;

  const billed = billedInMonth(db, month);
  const collected = collectedInMonth(db, month);

  let outstandingTotal = 0;
  let penaltiesTotal = 0;
  for (const lease of db.leases) {
    if (!LIVE.has(lease.status)) continue;
    const balance = leaseBalance(db, lease.id);
    outstandingTotal += balance.totalOutstandingCents;
    penaltiesTotal += balance.penaltiesDueCents;
  }
  const overdue = db.invoices.filter((i) => i.status === "OVERDUE" && i.type !== "PENALTY");

  const active = db.leases.filter((l) => l.status === "ACTIVE");
  const within = (days: number) =>
    active.filter((l) => l.daysToExpiry >= 0 && l.daysToExpiry <= days);
  const upcoming = within(90)
    .sort((a, b) => a.daysToExpiry - b.daysToExpiry)
    .slice(0, 10)
    .map((l) => ({
      leaseId: l.id,
      unitNo: l.unitNo,
      tenantName: l.tenantName,
      endDate: l.endDate,
      daysToExpiry: l.daysToExpiry,
    }));

  const months = Array.from({ length: monthCount }, (_, i) => addPeriods(from, i));
  const monthlyCollections: MonthlyCollection[] = months.map((m) => ({
    month: m,
    billedCents: billedInMonth(db, m),
    collectedCents: collectedInMonth(db, m),
  }));
  const monthlyIncomeExpense: MonthlyIncomeExpense[] = months.map((m) => ({
    month: m,
    incomeCents: incomeForMonth(db, m).totalCents,
    expensesCents: expensesForRange(db, firstOfMonth(m), lastOfMonth(m)).total,
  }));

  const recentPayments = db.payments
    .filter(
      (p) =>
        p.method !== "DEPOSIT_ADJUSTMENT" &&
        monthOf(dateOf(p.paidAt)) >= from &&
        monthOf(dateOf(p.paidAt)) <= to,
    )
    .sort((a, b) => b.paidAt.localeCompare(a.paidAt))
    .slice(0, 5);

  const openMaintenance = db.jobs
    .filter((j) => j.status !== "COMPLETED" && j.status !== "CANCELLED")
    .sort(
      (a, b) =>
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        a.reportedAt.localeCompare(b.reportedAt),
    )
    .slice(0, 5);

  return {
    asOf: nowColombo(),
    range: { from, to },
    units: {
      total,
      occupied,
      vacant,
      maintenance,
      occupancyPct: total === 0 ? 0 : Math.round((occupied / total) * 100),
    },
    collections: {
      month,
      billedCents: billed,
      collectedCents: collected,
      collectionRatePct: billed === 0 ? 0 : Math.min(100, Math.round((collected / billed) * 100)),
    },
    outstanding: {
      totalCents: outstandingTotal,
      overdueCents: overdue.reduce((sum, i) => sum + i.balanceCents, 0),
      penaltiesCents: penaltiesTotal,
      penaltiesThisMonthCents: db.penalties
        .filter((p) => p.status !== "WAIVED" && monthOf(p.date) === month)
        .reduce((sum, p) => sum + p.amountCents, 0),
      overdueInvoiceCount: overdue.length,
    },
    expiringLeases: {
      within30: within(30).length,
      within60: within(60).length,
      within90: within(90).length,
      upcoming,
    },
    openMaintenanceJobs: db.jobs.filter((j) => j.status !== "COMPLETED" && j.status !== "CANCELLED")
      .length,
    openMaintenance,
    monthlyCollections,
    monthlyIncomeExpense,
    topOverdueTenants: topOverdueTenants(db, today),
    recentPayments,
    recentActivity: recentActivity(db),
  };
}

function diffMonths(a: string, b: string): number {
  const [ay, am] = a.split("-").map(Number);
  const [by, bm] = b.split("-").map(Number);
  return (ay - by) * 12 + (am - bm);
}

function topOverdueTenants(db: Db, today: IsoDate): OverdueTenant[] {
  const rows: OverdueTenant[] = [];
  for (const lease of db.leases) {
    if (!LIVE.has(lease.status)) continue;
    const overdue = db.invoices.filter(
      (i) => i.leaseId === lease.id && i.status === "OVERDUE" && i.type !== "PENALTY",
    );
    if (overdue.length === 0) continue;
    const oldest = overdue.reduce(
      (min, i) => (i.dueDate < min ? i.dueDate : min),
      overdue[0].dueDate,
    );
    const penalties = leaseBalance(db, lease.id).penaltiesDueCents;
    rows.push({
      leaseId: lease.id,
      tenantId: lease.tenantId,
      tenantName: lease.tenantName,
      unitNo: lease.unitNo,
      overdueCents: overdue.reduce((s, i) => s + i.balanceCents, 0) + penalties,
      overdueInvoiceCount: overdue.length,
      oldestDueDate: oldest,
      daysOverdue: diffDays(today, oldest),
    });
  }
  return rows.sort((a, b) => b.overdueCents - a.overdueCents).slice(0, 5);
}

function recentActivity(db: Db): ActivityItem[] {
  const items: ActivityItem[] = [];
  for (const p of db.payments.filter((x) => x.method !== "DEPOSIT_ADJUSTMENT").slice(-8)) {
    items.push({
      id: `act_${p.id}`,
      title: "Payment received",
      description: `${p.unitNo} paid ${formatMoney(p.amountCents)} by ${p.method.replace(/_/g, " ").toLowerCase()}`,
      at: p.paidAt,
      tone: "green",
    });
  }
  for (const j of db.jobs.slice(-6)) {
    items.push({
      id: `act_${j.id}`,
      title: j.status === "COMPLETED" ? "Maintenance completed" : "Maintenance request",
      description: `${j.unitNo}: ${j.title}`,
      at: j.completedAt ?? j.reportedAt,
      tone: j.status === "COMPLETED" ? "teal" : "orange",
    });
  }
  for (const r of db.revisions.slice(-4)) {
    items.push({
      id: `act_${r.id}`,
      title: "Rent revised",
      description: `${r.unitNo} rent raised to ${formatMoney(r.newRentCents)}`,
      at: r.createdAt,
      tone: "purple",
    });
  }
  for (const s of db.settlements.filter((x) => x.approvedAt)) {
    items.push({
      id: `act_${s.id}`,
      title: "Settlement approved",
      description: `${s.unitNo} ${s.tenantName}`,
      at: s.approvedAt ?? "",
      tone: "blue",
    });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
}

export function tenantStatement(
  db: Db,
  leaseId: Id,
  from: IsoDate,
  to: IsoDate,
): TenantStatementReport {
  const lease = mustFind(db.leases, leaseId, "Lease");
  const tenant = mustFind(db.tenants, lease.tenantId, "Tenant");
  const all = db.ledger.filter((e) => e.leaseId === leaseId);
  const before = all.filter((e) => dateOf(e.createdAt) < from);
  const entries = all.filter((e) => dateOf(e.createdAt) >= from && dateOf(e.createdAt) <= to);
  const openingBalanceCents = before.length > 0 ? before[before.length - 1].balanceAfterCents : 0;
  const totalChargesCents = entries.reduce((s, e) => s + e.debitCents, 0);
  const totalPaymentsCents = entries.reduce((s, e) => s + e.creditCents, 0);
  return {
    lease,
    tenant,
    from,
    to,
    openingBalanceCents,
    totalChargesCents,
    totalPaymentsCents,
    closingBalanceCents: openingBalanceCents + totalChargesCents - totalPaymentsCents,
    entries,
  };
}

function incomeForMonth(db: Db, month: string) {
  let rentCents = 0;
  let maintenanceCents = 0;
  let penaltiesCents = 0;
  const paymentIds = new Set(
    db.payments.filter((p) => monthOf(dateOf(p.paidAt)) === month).map((p) => p.id),
  );
  for (const a of db.allocations) {
    if (!paymentIds.has(a.paymentId)) continue;
    if (a.targetType === "PENALTY") {
      penaltiesCents += a.amountCents;
      continue;
    }
    const invoice = db.invoices.find((i) => i.id === a.invoiceId);
    if (invoice?.type === "RENT") rentCents += a.amountCents;
    else if (invoice?.type === "MAINTENANCE") maintenanceCents += a.amountCents;
    else penaltiesCents += a.amountCents;
  }
  return {
    rentCents,
    maintenanceCents,
    penaltiesCents,
    totalCents: rentCents + maintenanceCents + penaltiesCents,
  };
}

function expensesForRange(db: Db, from: IsoDate, to: IsoDate) {
  const byCategory = new Map<Id, { categoryId: Id; categoryName: string; amountCents: Cents }>();
  for (const e of db.expenses) {
    if (e.date < from || e.date > to) continue;
    const row = byCategory.get(e.categoryId) ?? {
      categoryId: e.categoryId,
      categoryName: e.categoryName,
      amountCents: 0,
    };
    row.amountCents += e.amountCents;
    byCategory.set(e.categoryId, row);
  }
  const rows = [...byCategory.values()].sort((a, b) => b.amountCents - a.amountCents);
  return { rows, total: rows.reduce((s, r) => s + r.amountCents, 0) };
}

export function incomeExpenseReport(db: Db, month: string): IncomeExpenseReport {
  const income = incomeForMonth(db, month);
  const expenses = expensesForRange(db, firstOfMonth(month), lastOfMonth(month));
  return {
    month,
    income,
    expensesByCategory: expenses.rows,
    totalExpensesCents: expenses.total,
    netCents: income.totalCents - expenses.total,
  };
}

export function profitLossReport(db: Db, year: number): ProfitLossReport {
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    const incomeCents = incomeForMonth(db, month).totalCents;
    const expensesCents = expensesForRange(db, firstOfMonth(month), lastOfMonth(month)).total;
    return { month, incomeCents, expensesCents, netCents: incomeCents - expensesCents };
  });
  const yearExpenses = expensesForRange(db, `${year}-01-01`, `${year}-12-31`);
  const totalIncomeCents = months.reduce((s, m) => s + m.incomeCents, 0);
  return {
    year,
    months,
    totalIncomeCents,
    totalExpensesCents: yearExpenses.total,
    netProfitCents: totalIncomeCents - yearExpenses.total,
    expensesByCategory: yearExpenses.rows,
  };
}

/** Occupancy as of today, by block, with the units that are not let and a 12 month trend. */
/** A unit with a tenant in it. MOVING_OUT units are still let and still pay rent until settlement. */
function isLet(unit: { status: string }): boolean {
  return unit.status === "OCCUPIED" || unit.status === "MOVING_OUT";
}

export function occupancyReport(db: Db, today: IsoDate): OccupancyReport {
  const units = db.units;
  const count = (status: string) => units.filter((u) => u.status === status).length;
  const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part * 100) / whole));
  const blocks = [...new Set(units.map((u) => u.unitNo.split("-")[0]))].sort();
  const byBlock = blocks.map((block) => {
    const inBlock = units.filter((u) => u.unitNo.split("-")[0] === block);
    const occupiedUnits = inBlock.filter(isLet).length;
    return {
      block,
      totalUnits: inBlock.length,
      occupiedUnits,
      vacantUnits: inBlock.filter((u) => u.status === "VACANT").length,
      maintenanceUnits: inBlock.filter((u) => u.status === "MAINTENANCE").length,
      occupancyPct: pct(occupiedUnits, inBlock.length),
    };
  });
  const notLet = units
    .filter((u) => !isLet(u))
    .sort((a, b) => a.status.localeCompare(b.status) || a.unitNo.localeCompare(b.unitNo));
  const currentMonth = monthOf(today);
  const trend = Array.from({ length: 12 }, (_, i) => {
    const month = addPeriods(currentMonth, i - 11);
    let occupiedUnits: number;
    if (month === currentMonth) {
      occupiedUnits = units.filter(isLet).length;
    } else {
      const end = lastOfMonth(month);
      occupiedUnits = new Set(
        db.leases
          .filter(
            (l) =>
              l.status !== "DRAFT" &&
              l.startDate <= end &&
              (l.status === "ACTIVE" || (l.moveOutDate ?? l.endDate) >= end),
          )
          .map((l) => l.unitId),
      ).size;
    }
    return { month, occupiedUnits, occupancyPct: pct(occupiedUnits, units.length) };
  });
  return {
    asOf: today,
    totalUnits: units.length,
    occupiedUnits: units.filter(isLet).length,
    vacantUnits: count("VACANT"),
    maintenanceUnits: count("MAINTENANCE"),
    occupancyPct: pct(units.filter(isLet).length, units.length),
    potentialRentLostCents: notLet.reduce((sum, u) => sum + u.baseRentCents, 0),
    byBlock,
    vacant: notLet.map((u) => ({
      unitId: u.id,
      unitNo: u.unitNo,
      type: u.type,
      floor: u.floor,
      status: u.status as "VACANT" | "MAINTENANCE",
      baseRentCents: u.baseRentCents,
    })),
    trend,
  };
}

export function arrearsReport(db: Db, today: IsoDate): ArrearsReport {
  const rows: ArrearsRow[] = [];
  for (const lease of db.leases) {
    if (!LIVE.has(lease.status)) continue;
    const row: ArrearsRow = {
      leaseId: lease.id,
      tenantName: lease.tenantName,
      unitNo: lease.unitNo,
      currentCents: 0,
      days1to30Cents: 0,
      days31to60Cents: 0,
      days61PlusCents: 0,
      penaltiesCents: 0,
      totalCents: 0,
    };
    for (const inv of db.invoices) {
      if (inv.leaseId !== lease.id || inv.status === "VOID" || inv.type === "PENALTY") continue;
      const balance = inv.amountCents - inv.paidCents;
      if (balance <= 0) continue;
      const late = diffDays(today, inv.dueDate);
      if (late <= 0) row.currentCents += balance;
      else if (late <= 30) row.days1to30Cents += balance;
      else if (late <= 60) row.days31to60Cents += balance;
      else row.days61PlusCents += balance;
    }
    row.penaltiesCents = leaseBalance(db, lease.id).penaltiesDueCents;
    row.totalCents =
      row.currentCents +
      row.days1to30Cents +
      row.days31to60Cents +
      row.days61PlusCents +
      row.penaltiesCents;
    if (row.totalCents > 0) rows.push(row);
  }
  rows.sort((a, b) => b.totalCents - a.totalCents);
  return { asOf: today, rows, totalCents: rows.reduce((s, r) => s + r.totalCents, 0) };
}
