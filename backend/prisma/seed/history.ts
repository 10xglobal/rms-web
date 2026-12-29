/**
 * Billing history (handover 9.4): 13 months replayed day by day through the real BillingEngine, so
 * invoices, payments, penalties, revisions and the ledger obey the same rules as the API.
 *
 * Per day, in job order: on the billing day generate next month's invoices and plan each one's
 * payment from the tenant's profile, apply rent revisions, apply move-outs, accrue penalties, then
 * record the payments planned for the day.
 */
import type { NotificationEvent, PaymentMethod, PrismaClient } from '@prisma/client';
import { BillingEngine } from '../../src/billing/billing-engine';
import { DocumentSequenceService } from '../../src/common/sequences/document-sequence.service';
import type { ObjectStore } from '../../src/files/object-store';
import { Notifier } from '../../src/notifications/notifier';
import { toCents } from '../../src/common/money/money';
import { addDays, addPeriods, colomboAt, dayOfMonth, dbDate, monthOf } from '../../src/common/time/dates';
import { planInspections } from './inspections';
import { planMaintenance } from './operations';
import type { SeededLease } from './portfolio';
import { Rng } from './portfolio';

type ProfileKind = 'PUNCTUAL' | 'LATE' | 'PARTIAL' | 'DELINQUENT';

interface Profile {
  kind: ProfileKind;
  /** DELINQUENT only: rent periods from this one on are never paid. */
  unpaidFromPeriod: string | null;
  method: PaymentMethod;
}

interface PayPlan {
  leaseId: string;
  /** null pays everything payable. */
  amountCents: number | null;
}

const DELINQUENT = [8, 13, 19, 22, 30];
const PARTIAL = [4, 11, 17];
const LATE = [2, 6, 9, 14, 20, 24, 26];

export interface HistoryResult {
  invoices: number;
  payments: number;
  penalties: number;
  revisions: number;
  ledgerRows: number;
  notifications: number;
  inventoryItems: number;
}

/** Messages are replayed for the last 75 days only (handover 9.5). */
const NOTIFY_DAYS = 75;

export async function seedHistory(
  prisma: PrismaClient,
  opts: { today: string; now: Date; leases: SeededLease[]; accountantId: string; adminId: string; adminName: string; store: ObjectStore },
): Promise<HistoryResult> {
  const { today, leases, accountantId } = opts;
  const engine = new BillingEngine(new DocumentSequenceService());
  const notifier = new Notifier();
  const notifyFrom = addDays(today, -NOTIFY_DAYS);
  /** A message moment on a replayed day, never later than now. */
  const sendAt = (date: string, time: string) => {
    const at = colomboAt(date, time);
    return at > opts.now ? new Date(opts.now.getTime() - 60_000) : at;
  };
  const rng = new Rng(20261203);
  const rules = await engine.rules(prisma);
  const currentMonth = monthOf(today);
  const simStart = `${addPeriods(currentMonth, -13)}-${String(rules.billingDay).padStart(2, '0')}`;

  // Profiles --------------------------------------------------------------------
  const profiles = new Map<string, Profile>();
  const byIndex = new Map<number, SeededLease>(leases.map((l) => [l.index, l]));
  for (const lease of leases) {
    const kind: ProfileKind = DELINQUENT.includes(lease.index)
      ? 'DELINQUENT'
      : PARTIAL.includes(lease.index)
        ? 'PARTIAL'
        : LATE.includes(lease.index)
          ? 'LATE'
          : 'PUNCTUAL';
    let unpaidFromPeriod: string | null = null;
    if (kind === 'DELINQUENT') {
      const moveOutMonth = lease.moveOutDate ? monthOf(lease.moveOutDate) : currentMonth;
      unpaidFromPeriod =
        lease.index === 30
          ? addPeriods(moveOutMonth, -2)
          : lease.index === 22
            ? moveOutMonth
            : lease.index === 8
              ? addPeriods(currentMonth, -2)
              : addPeriods(currentMonth, -1);
    }
    const method = rng.pick<PaymentMethod>(['BANK_TRANSFER', 'BANK_TRANSFER', 'BANK_TRANSFER', 'CASH', 'CHEQUE', 'CARD']);
    profiles.set(lease.id, { kind, unpaidFromPeriod, method });
  }

  // Move-outs: notice 30 days before the move-out date. Settlements close the lease later.
  const events = new Map<string, (() => Promise<void>)[]>();
  const on = (date: string, fn: () => Promise<void>) => {
    const day = date < simStart ? simStart : date;
    if (day > today) return;
    events.set(day, [...(events.get(day) ?? []), fn]);
  };
  for (const lease of leases) {
    if (lease.finalStatus === 'ACTIVE' || !lease.moveOutDate) continue;
    const moveOutDate = lease.moveOutDate;
    on(addDays(moveOutDate, -30), async () => {
      await prisma.lease.update({ where: { id: lease.id }, data: { status: 'MOVE_OUT', moveOutDate: dbDate(moveOutDate) } });
    });
    // CLOSED leases are closed by their deposit settlement (seed/inspections.ts).
  }

  // Payment plans -----------------------------------------------------------------
  const plans = new Map<string, PayPlan[]>();
  const plan = (date: string, item: PayPlan) => {
    if (date > today) return;
    plans.set(date, [...(plans.get(date) ?? []), item]);
  };

  const reference = (method: PaymentMethod): string | null =>
    method === 'CASH'
      ? null
      : method === 'CHEQUE'
        ? `CHQ ${rng.int(100_000, 999_999)}`
        : method === 'CARD'
          ? `POS${rng.int(100_000, 999_999)}`
          : `TRF${rng.int(1_000_000, 9_999_999)}`;

  let payments = 0;
  const execute = async (date: string, item: PayPlan) => {
    const lease = await prisma.lease.findUniqueOrThrow({ where: { id: item.leaseId }, select: { status: true } });
    if (lease.status === 'CLOSED' || lease.status === 'DRAFT') return;
    const profile = profiles.get(item.leaseId)!;
    let charges = await engine.outstandingCharges(prisma, item.leaseId);
    if (profile.kind === 'DELINQUENT' && profile.unpaidFromPeriod) {
      const from = profile.unpaidFromPeriod;
      const penaltyPeriods = new Map(
        (
          await prisma.penalty.findMany({
            where: { leaseId: item.leaseId, status: { in: ['ACCRUED', 'PARTLY_PAID'] } },
            select: { id: true, invoice: { select: { period: true } } },
          })
        ).map((p) => [p.id, p.invoice.period]),
      );
      const invoicePeriods = new Map(
        (
          await prisma.invoice.findMany({ where: { leaseId: item.leaseId, status: { notIn: ['VOID', 'PAID'] } }, select: { id: true, period: true } })
        ).map((i) => [i.id, i.period]),
      );
      charges = charges.filter((c) => {
        const period = c.targetType === 'PENALTY' ? penaltyPeriods.get(c.id) : invoicePeriods.get(c.id);
        return !(period && period >= from);
      });
    }
    const outstanding = charges.reduce((sum, c) => sum + c.outstandingCents, 0);
    if (outstanding <= 0) return;
    const method = rng.chance(0.75) ? profile.method : 'BANK_TRANSFER';
    const planned = colomboAt(date, `${String(rng.int(9, 16)).padStart(2, '0')}:${String(rng.int(0, 59)).padStart(2, '0')}:00`);
    // A payment planned for later today is recorded just before now, never in the future.
    const paidAt = planned > opts.now ? new Date(opts.now.getTime() - 60_000) : planned;
    const base = { leaseId: item.leaseId, method, reference: reference(method), paidAt, recordedById: accountantId };
    await prisma.$transaction(async (tx) => {
      let result: { paymentId: string };
      if (item.amountCents !== null) {
        result = await engine.recordPayment(tx, { ...base, amountCents: Math.min(item.amountCents, outstanding), mode: 'AUTO' }, date);
      } else if (profile.kind === 'DELINQUENT') {
        result = await engine.recordPayment(
          tx,
          {
            ...base,
            amountCents: outstanding,
            mode: 'MANUAL',
            allocations: charges.map((c) => ({
              targetType: c.targetType,
              invoiceId: c.targetType === 'INVOICE' ? c.id : undefined,
              penaltyId: c.targetType === 'PENALTY' ? c.id : undefined,
              amountCents: c.outstandingCents,
            })),
          },
          date,
        );
      } else {
        result = await engine.recordPayment(tx, { ...base, amountCents: outstanding, mode: 'AUTO' }, date);
      }
      if (date >= notifyFrom) await notifier.receiptIssued(tx, result.paymentId, { date, at: paidAt, delivered: true });
    });
    payments++;
  };

  // Maintenance jobs happen inside the replay, so their invoices and payments hit the ledger on the day.
  await planMaintenance(prisma, { today, notifyFrom, leases, engine, notifier, hooks: { on, plan, sendAt } });
  // Inventory, inspections and settlements: move-outs and settlements run on their replay day.
  const inspections = await planInspections(prisma, { today, notifyFrom, leases, store: opts.store, engine, notifier, hooks: { on, plan, sendAt } });

  // Revisions for anniversaries before the window (the mock does the same).
  await engine.applyRentRevisions(prisma, addDays(simStart, -1));

  // Day by day ------------------------------------------------------------------------
  for (let d = simStart; d <= today; d = addDays(d, 1)) {
    if (dayOfMonth(d) === rules.billingDay) {
      const period = addPeriods(monthOf(d), 1);
      const { created } = await engine.generateInvoices(prisma, period, { issueDate: d, today: d, at: colomboAt(d, '00:30:00') });
      const invoices = await prisma.invoice.findMany({
        where: { id: { in: created } },
        orderBy: { number: 'asc' },
        select: { leaseId: true, amount: true, dueDate: true, period: true },
      });
      for (const inv of invoices) {
        const profile = profiles.get(inv.leaseId)!;
        if (profile.kind === 'DELINQUENT' && profile.unpaidFromPeriod && inv.period && inv.period >= profile.unpaidFromPeriod) continue;
        const dueDate = inv.dueDate.toISOString().slice(0, 10);
        const kind: ProfileKind = profile.kind === 'DELINQUENT' ? 'LATE' : profile.kind;
        const effective: ProfileKind = kind === 'PUNCTUAL' && rng.chance(0.08) ? 'LATE' : kind;
        if (effective === 'PUNCTUAL') {
          plan(addDays(dueDate, -rng.int(0, 3)), { leaseId: inv.leaseId, amountCents: null });
        } else if (effective === 'LATE') {
          plan(addDays(dueDate, rng.int(2, 18)), { leaseId: inv.leaseId, amountCents: null });
        } else {
          const part = Math.floor((toCents(inv.amount) * rng.int(55, 70)) / 100 / 100_000) * 100_000;
          plan(addDays(dueDate, rng.int(0, 4)), { leaseId: inv.leaseId, amountCents: part });
          plan(addDays(dueDate, rng.int(12, 24)), { leaseId: inv.leaseId, amountCents: null });
        }
      }
    }
    const revised = await engine.applyRentRevisions(prisma, d);
    for (const fn of events.get(d) ?? []) await fn();
    await engine.accruePenalties(prisma, d);
    if (d >= notifyFrom) {
      for (const id of revised) await notifier.rentRevisionNotice(prisma, id, { date: d, at: sendAt(d, '09:00:00'), delivered: true });
      await notifier.paymentReminders(prisma, d, { at: sendAt(d, '09:05:00'), delivered: true });
      await notifier.leaseExpiryAlerts(prisma, d, { at: sendAt(d, '09:10:00'), delivered: true });
    }
    for (const item of plans.get(d) ?? []) await execute(d, item);
  }

  // Two recent penalties waived by the admin, with a reason (handover 9.5).
  const waivable = await prisma.penalty.findMany({
    where: { status: 'ACCRUED', date: { gte: dbDate(addDays(today, -40)) }, lease: { status: 'ACTIVE' } },
    orderBy: [{ date: 'asc' }, { id: 'asc' }],
    select: { id: true, leaseId: true },
  });
  const reasons = ['Bank transfer delayed by a public holiday', 'Goodwill, first late payment in two years'];
  const seen = new Set<string>();
  for (const penalty of waivable) {
    if (seen.has(penalty.leaseId) || seen.size >= reasons.length) continue;
    const reason = reasons[seen.size];
    seen.add(penalty.leaseId);
    await prisma.$transaction(async (tx) => {
      await engine.waivePenalty(tx, penalty.id, reason, { id: opts.adminId, name: opts.adminName }, colomboAt(today, '10:15:00'));
      await tx.auditLog.create({
        data: { userId: opts.adminId, userName: opts.adminName, action: 'WAIVE', entity: 'Penalty', entityId: penalty.id, after: { reason }, ip: '10.0.4.21', createdAt: colomboAt(today, '10:15:00') },
      });
    });
  }

  // Leases and their final state must agree with the portfolio plan.
  for (const lease of byIndex.values()) {
    const row = await prisma.lease.findUniqueOrThrow({ where: { id: lease.id }, select: { status: true } });
    if (row.status !== lease.finalStatus) {
      await prisma.lease.update({
        where: { id: lease.id },
        data: { status: lease.finalStatus, moveOutDate: lease.moveOutDate ? dbDate(lease.moveOutDate) : null },
      });
    }
  }
  await engine.syncInvoiceStatuses(prisma, today);

  // Staff bells (D9 alerts arrive with maintenance and the jobs): a few per demo login, newest unread.
  const staff = await prisma.user.findMany({ where: { role: { not: 'TENANT' } }, select: { id: true, role: true } });
  for (const user of staff) {
    const alerts: [NotificationEvent, string, string][] =
      user.role === 'MAINTENANCE'
        ? [
            ['MAINTENANCE_UPDATE', 'New job assigned', 'A maintenance job was assigned to you.'],
            ['MAINTENANCE_UPDATE', 'Job scheduled', 'A visit is scheduled for tomorrow.'],
          ]
        : [
            ['OVERDUE_NOTICE', 'Overdue invoices need follow up', 'Several rent invoices are overdue and accruing penalties.'],
            ['LEASE_EXPIRY_30', 'Leases expiring within 30 days', 'Review renewals for leases ending this month.'],
            ['MAINTENANCE_UPDATE', 'Maintenance request awaiting approval', 'A tenant raised a new request.'],
            ['RECEIPT_ISSUED', 'Payment recorded', 'A payment was recorded and a receipt issued.'],
          ];
    for (const [i, [event, subject, body]] of alerts.entries()) {
      const at = sendAt(addDays(today, -i), `${String(8 + i).padStart(2, '0')}:30:00`);
      await notifier.notifyUsers(prisma, { event, userIds: [user.id], subject, body, at, dedupe: `seed:${i}` });
      if (i >= 2) await prisma.notification.updateMany({ where: { dedupeKey: `seed:${i}:${user.id}` }, data: { status: 'READ', readAt: at } });
    }
  }
  // Tenants have read their older in app messages.
  await prisma.$executeRaw`UPDATE "Notification" SET status = 'READ', "readAt" = "createdAt" + interval '2 hours'
    WHERE channel = 'IN_APP' AND "tenantId" IS NOT NULL AND "createdAt" < ${colomboAt(addDays(today, -3), '00:00:00')}`;

  const [invoices, penalties, revisions, ledgerRows, notifications] = await Promise.all([
    prisma.invoice.count(),
    prisma.penalty.count(),
    prisma.rentRevision.count(),
    prisma.ledgerEntry.count(),
    prisma.notification.count(),
  ]);
  return { invoices, payments, penalties, revisions, ledgerRows, notifications, inventoryItems: inspections.items };
}
