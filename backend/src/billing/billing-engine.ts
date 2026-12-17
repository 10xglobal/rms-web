import { Injectable } from '@nestjs/common';
import type {
  AllocationTarget,
  InvoiceStatus,
  InvoiceType,
  LedgerEntryType,
  PaymentMethod,
  PrismaClient,
  ReversalReasonType,
} from '@prisma/client';
import { Prisma } from '@prisma/client';
import {
  allocateOldestFirst,
  type Charge,
  deriveInvoiceStatus,
  orderedCharges,
  penaltyForDay,
  rentOnDate as rentOnDateRule,
  revisedRent,
} from '../common/domain/rules';
import { Errors } from '../common/errors/api-error';
import { type Cents, formatLkr, fromCents, toCents } from '../common/money/money';
import { DocumentSequenceService } from '../common/sequences/document-sequence.service';
import {
  addDays,
  addMonths,
  colomboAt,
  colomboDateOf,
  dbDate,
  diffDays,
  firstOfMonth,
  type IsoDate,
  isoDate,
  lastOfMonth,
} from '../common/time/dates';
import { LIVE_LEASE_STATUSES, reportedLeaseStatus } from '../leases/lease-status';

type Tx = Prisma.TransactionClient;

export interface Actor {
  id: string;
  name: string;
}

export interface BillingRules {
  billingDay: number;
  penaltyRateBps: number;
  penaltyGraceDays: number;
  penaltyCapPct: number | null;
  rentIncreaseBps: number;
}

export interface NewInvoice {
  leaseId: string;
  type: InvoiceType;
  period: string | null;
  description: string;
  amountCents: Cents;
  issueDate: IsoDate;
  dueDate: IsoDate;
  maintenanceJobId?: string | null;
}

export interface ManualAllocationInput {
  targetType: AllocationTarget;
  invoiceId?: string;
  penaltyId?: string;
  amountCents: Cents;
}

export interface RecordPaymentInput {
  leaseId: string;
  amountCents: Cents;
  method: PaymentMethod;
  reference: string | null;
  paidAt: Date;
  mode: 'AUTO' | 'MANUAL';
  allocations?: ManualAllocationInput[];
  recordedById: string;
  /** Deposit adjustments made by a settlement carry no receipt. */
  noReceipt?: boolean;
}

interface InvoiceFigures {
  id: string;
  leaseId: string;
  number: string;
  type: InvoiceType;
  period: string | null;
  description: string;
  amount: Prisma.Decimal;
  paid: Prisma.Decimal;
  issueDate: Date;
  dueDate: Date;
  sentAt: Date | null;
  status: InvoiceStatus;
}

/** Label of an invoice in allocation lists: "Rent 2026-11", otherwise its description. */
export function invoiceLabel(invoice: { type: InvoiceType; period: string | null; number: string; description: string }): string {
  return invoice.type === 'RENT' ? `Rent ${invoice.period ?? invoice.number}` : invoice.description;
}

export function penaltyLabel(invoiceNumber: string, date: IsoDate): string {
  return `Penalty ${invoiceNumber} ${date}`;
}

/** "BANK_TRANSFER" to "bank transfer", for ledger descriptions. */
function methodWords(method: PaymentMethod): string {
  return method.replace(/_/g, ' ').toLowerCase();
}

function percentText(bps: number): string {
  return `${Number((bps / 100).toFixed(2))}%`;
}

/**
 * Every money change goes through here (handover section 4), so the API, the scheduled jobs and the
 * seed replay share one implementation. Methods that take a transaction expect the caller to hold
 * the lease row lock (`lockLease`), which serialises money changes per lease (handover 2.9).
 * Dates are passed in explicitly: `today` is the Colombo business date, `at` the moment recorded.
 * Ported from frontend/src/mocks/domain/engine.ts.
 */
@Injectable()
export class BillingEngine {
  constructor(private readonly sequences: DocumentSequenceService) {}

  async rules(db: Tx | PrismaClient): Promise<BillingRules> {
    const row = await db.billingSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
    return {
      billingDay: row.billingDay,
      penaltyRateBps: row.penaltyRateBps,
      penaltyGraceDays: row.penaltyGraceDays,
      penaltyCapPct: row.penaltyCapPct,
      rentIncreaseBps: row.rentIncreaseBps,
    };
  }

  /** Row lock on the lease for the rest of the transaction. 404 when it does not exist. */
  async lockLease(tx: Tx, leaseId: string): Promise<void> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Lease" WHERE "id" = ${leaseId}::uuid FOR UPDATE`;
    if (rows.length === 0) throw Errors.notFound('Lease');
  }

  // -------------------------------------------------------------------------
  // Ledger
  // -------------------------------------------------------------------------

  /** Appends a ledger row. balance = previous + debit - credit, in insertion order. */
  async postLedger(
    tx: Tx,
    entry: {
      leaseId: string;
      type: LedgerEntryType;
      debitCents?: Cents;
      creditCents?: Cents;
      description: string;
      sourceType: string;
      sourceId: string;
      at: Date;
    },
  ): Promise<void> {
    const debit = entry.debitCents ?? 0;
    const credit = entry.creditCents ?? 0;
    const last = await tx.ledgerEntry.findFirst({
      where: { leaseId: entry.leaseId },
      orderBy: { seq: 'desc' },
      select: { balanceAfter: true },
    });
    const balance = toCents(last?.balanceAfter) + debit - credit;
    await tx.ledgerEntry.create({
      data: {
        leaseId: entry.leaseId,
        type: entry.type,
        debit: fromCents(debit),
        credit: fromCents(credit),
        balanceAfter: fromCents(balance),
        description: entry.description,
        sourceType: entry.sourceType,
        sourceId: entry.sourceId,
        createdAt: entry.at,
      },
    });
  }

  async ledgerBalance(db: Tx | PrismaClient, leaseId: string): Promise<Cents> {
    const last = await db.ledgerEntry.findFirst({
      where: { leaseId },
      orderBy: { seq: 'desc' },
      select: { balanceAfter: true },
    });
    return toCents(last?.balanceAfter);
  }

  // -------------------------------------------------------------------------
  // Charges and balances
  // -------------------------------------------------------------------------

  /**
   * Everything on a lease a payment can clear, in AUTO allocation order. The same list backs
   * GET /leases/{id}/outstanding-charges and POST /payments, so the preview matches the result.
   */
  async outstandingCharges(db: Tx | PrismaClient, leaseId: string): Promise<Charge[]> {
    const [penalties, invoices] = await Promise.all([
      db.penalty.findMany({
        where: { leaseId, status: { in: ['ACCRUED', 'PARTLY_PAID'] } },
        select: { id: true, date: true, amount: true, paid: true, invoice: { select: { number: true } } },
      }),
      db.invoice.findMany({
        where: { leaseId, status: { notIn: ['VOID', 'PAID'] } },
        select: { id: true, type: true, period: true, number: true, description: true, dueDate: true, amount: true, paid: true },
      }),
    ]);
    const charges: Charge[] = [];
    for (const p of penalties) {
      const outstandingCents = toCents(p.amount) - toCents(p.paid);
      if (outstandingCents <= 0) continue;
      const date = isoDate(p.date);
      charges.push({ kind: 'PENALTY', targetType: 'PENALTY', id: p.id, date, outstandingCents, label: penaltyLabel(p.invoice.number, date) });
    }
    for (const inv of invoices) {
      const outstandingCents = toCents(inv.amount) - toCents(inv.paid);
      if (outstandingCents <= 0) continue;
      charges.push({
        kind: inv.type === 'RENT' ? 'RENT' : inv.type === 'MAINTENANCE' ? 'MAINTENANCE' : 'PENALTY',
        targetType: 'INVOICE',
        id: inv.id,
        date: isoDate(inv.dueDate),
        outstandingCents,
        label: invoiceLabel(inv),
      });
    }
    return orderedCharges(charges);
  }

  async leaseBalance(
    db: Tx | PrismaClient,
    leaseId: string,
    today: IsoDate,
  ): Promise<{
    leaseId: string;
    rentDueCents: Cents;
    penaltiesDueCents: Cents;
    maintenanceDueCents: Cents;
    totalOutstandingCents: Cents;
    creditCents: Cents;
    ledgerBalanceCents: Cents;
    overdueInvoiceCount: number;
  }> {
    const [charges, ledgerBalanceCents, overdueInvoiceCount] = await Promise.all([
      this.outstandingCharges(db, leaseId),
      this.ledgerBalance(db, leaseId),
      db.invoice.count({ where: { leaseId, status: { notIn: ['VOID', 'PAID'] }, dueDate: { lt: dbDate(today) } } }),
    ]);
    let rentDueCents = 0;
    let maintenanceDueCents = 0;
    let penaltiesDueCents = 0;
    for (const c of charges) {
      if (c.kind === 'RENT') rentDueCents += c.outstandingCents;
      else if (c.kind === 'MAINTENANCE') maintenanceDueCents += c.outstandingCents;
      else penaltiesDueCents += c.outstandingCents;
    }
    return {
      leaseId,
      rentDueCents,
      penaltiesDueCents,
      maintenanceDueCents,
      totalOutstandingCents: rentDueCents + penaltiesDueCents + maintenanceDueCents,
      creditCents: Math.max(0, -ledgerBalanceCents),
      ledgerBalanceCents,
      overdueInvoiceCount,
    };
  }

  // -------------------------------------------------------------------------
  // Invoices (4.1) and credit (4.5)
  // -------------------------------------------------------------------------

  /** Rent that applies to an invoice due on `date` (D1). Only ACTIVE leases are revised. */
  rentOnDate(
    lease: { status: string; monthlyRent: Prisma.Decimal; nextRevisionDate: Date; endDate: Date; rentIncreaseBps: number | null },
    defaultBps: number,
    date: IsoDate,
  ): Cents {
    const monthlyRentCents = toCents(lease.monthlyRent);
    if (lease.status !== 'ACTIVE') return monthlyRentCents;
    return rentOnDateRule({
      monthlyRentCents,
      nextRevisionDate: isoDate(lease.nextRevisionDate),
      endDate: isoDate(lease.endDate),
      rateBps: lease.rentIncreaseBps ?? defaultBps,
      onDate: date,
    });
  }

  private async saveInvoiceFigures(tx: Tx, invoice: InvoiceFigures, paidCents: Cents, today: IsoDate): Promise<void> {
    const status = deriveInvoiceStatus({
      current: invoice.status,
      amountCents: toCents(invoice.amount),
      paidCents,
      dueDate: isoDate(invoice.dueDate),
      today,
      sent: invoice.sentAt !== null,
    });
    await tx.invoice.update({ where: { id: invoice.id }, data: { paid: fromCents(paidCents), status } });
  }

  /**
   * Inserts an invoice, posts its ledger debit and applies any account credit. Rent invoices from
   * the generator are sent straight away, manual ones start as DRAFT.
   */
  async createInvoice(tx: Tx, input: NewInvoice, opts: { today: IsoDate; sent: boolean; at: Date }): Promise<string> {
    const number = await this.sequences.next(tx, 'INV', Number(input.issueDate.slice(0, 4)));
    const status = deriveInvoiceStatus({
      current: 'DRAFT',
      amountCents: input.amountCents,
      paidCents: 0,
      dueDate: input.dueDate,
      today: opts.today,
      sent: opts.sent,
    });
    const invoice = await tx.invoice.create({
      data: {
        number,
        leaseId: input.leaseId,
        type: input.type,
        period: input.period,
        description: input.description,
        amount: fromCents(input.amountCents),
        issueDate: dbDate(input.issueDate),
        dueDate: dbDate(input.dueDate),
        status,
        sentAt: opts.sent ? opts.at : null,
        maintenanceJobId: input.maintenanceJobId ?? null,
        createdAt: opts.at,
      },
    });
    await this.postLedger(tx, {
      leaseId: input.leaseId,
      type: 'INVOICE',
      debitCents: input.amountCents,
      description: `${number} ${input.description}`,
      sourceType: 'INVOICE',
      sourceId: invoice.id,
      at: opts.at,
    });
    await this.applyCredit(tx, invoice, opts.today, opts.at);
    return invoice.id;
  }

  /**
   * Overpayment credit (4.5): unallocated money on earlier POSTED payments goes to a new invoice,
   * oldest payment first. No money moves on the ledger, an informational CREDIT_APPLIED row says so.
   */
  async applyCredit(tx: Tx, invoice: InvoiceFigures, today: IsoDate, at: Date): Promise<Cents> {
    const sources = await tx.payment.findMany({
      where: { leaseId: invoice.leaseId, status: 'POSTED', unallocated: { gt: 0 } },
      orderBy: [{ paidAt: 'asc' }, { id: 'asc' }],
      select: { id: true, unallocated: true },
    });
    let remaining = toCents(invoice.amount) - toCents(invoice.paid);
    let applied = 0;
    for (const payment of sources) {
      if (remaining <= 0) break;
      const amountCents = Math.min(remaining, toCents(payment.unallocated));
      if (amountCents <= 0) continue;
      await tx.paymentAllocation.create({
        data: {
          paymentId: payment.id,
          targetType: 'INVOICE',
          invoiceId: invoice.id,
          targetLabel: invoiceLabel(invoice),
          amount: fromCents(amountCents),
          creditApplied: true,
          createdAt: new Date(at.getTime() + sources.indexOf(payment)),
        },
      });
      await tx.payment.update({
        where: { id: payment.id },
        data: { unallocated: fromCents(toCents(payment.unallocated) - amountCents) },
      });
      remaining -= amountCents;
      applied += amountCents;
    }
    if (applied > 0) {
      await this.saveInvoiceFigures(tx, invoice, toCents(invoice.paid) + applied, today);
      await this.postLedger(tx, {
        leaseId: invoice.leaseId,
        type: 'CREDIT_APPLIED',
        description: `Credit applied to ${invoice.number}: ${formatLkr(applied)}`,
        sourceType: 'INVOICE',
        sourceId: invoice.id,
        at: new Date(at.getTime() + 1),
      });
    }
    return applied;
  }

  /**
   * Monthly rent invoicing (4.1). One RENT invoice per live lease covering the period, at the rent
   * in effect on its due date. Idempotent: existing non void invoices are counted as skipped.
   * Each lease is its own transaction, so one failure does not undo the others.
   */
  async generateInvoices(
    prisma: PrismaClient,
    period: string,
    opts: { issueDate: IsoDate; today: IsoDate; at: Date },
  ): Promise<{ created: string[]; skipped: number }> {
    const from = firstOfMonth(period);
    const to = lastOfMonth(period);
    const rules = await this.rules(prisma);
    const leases = await prisma.lease.findMany({
      where: { status: { in: LIVE_LEASE_STATUSES }, startDate: { lte: dbDate(to) } },
      orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
    });
    const created: string[] = [];
    let skipped = 0;
    for (const lease of leases) {
      const expired = reportedLeaseStatus(lease.status, lease.endDate, opts.today) === 'EXPIRED';
      const covers = lease.moveOutDate ? isoDate(lease.moveOutDate) >= from : isoDate(lease.endDate) >= from || expired;
      if (!covers) continue;
      const result = await prisma.$transaction(async (tx) => {
        await this.lockLease(tx, lease.id);
        const exists = await tx.invoice.findFirst({
          where: { leaseId: lease.id, type: 'RENT', period, status: { not: 'VOID' } },
          select: { id: true },
        });
        if (exists) return null;
        const dueDate = `${period}-${String(lease.dueDay).padStart(2, '0')}`;
        return this.createInvoice(
          tx,
          {
            leaseId: lease.id,
            type: 'RENT',
            period,
            description: `Monthly rent ${period}`,
            amountCents: this.rentOnDate(lease, rules.rentIncreaseBps, dueDate),
            issueDate: opts.issueDate,
            dueDate,
          },
          { today: opts.today, sent: true, at: opts.at },
        );
      });
      if (result) created.push(result);
      else skipped++;
    }
    return { created, skipped };
  }

  async voidInvoice(tx: Tx, invoiceId: string, reason: string, opts: { today: IsoDate; at: Date }): Promise<void> {
    const found = await tx.invoice.findUnique({ where: { id: invoiceId }, select: { leaseId: true } });
    if (!found) throw Errors.notFound('Invoice');
    await this.lockLease(tx, found.leaseId);
    const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    if (invoice.status === 'VOID') throw Errors.conflict('Invoice is already void');
    if (toCents(invoice.paid) > 0) throw Errors.conflict('Reverse the payment allocations before voiding a paid invoice');
    const outstanding = toCents(invoice.amount) - toCents(invoice.paid);
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: 'VOID', voidReason: reason, voidedAt: opts.at } });
    // D18: a voided maintenance invoice unlocks the job's costs so staff can correct and re-invoice.
    await tx.maintenanceJob.updateMany({ where: { invoiceId }, data: { invoiceId: null } });
    await this.postLedger(tx, {
      leaseId: invoice.leaseId,
      type: 'REVERSAL',
      creditCents: outstanding,
      description: `Void ${invoice.number}: ${reason}`,
      sourceType: 'INVOICE',
      sourceId: invoice.id,
      at: opts.at,
    });
  }

  // -------------------------------------------------------------------------
  // Penalties (4.3)
  // -------------------------------------------------------------------------

  /**
   * One invoice, one day. Simple interest on the unpaid rent after the grace days, capped per
   * invoice (waived penalties still use cap room). Idempotent on (invoice, date).
   */
  async accrueInvoicePenalty(tx: Tx, invoiceId: string, date: IsoDate, rules: BillingRules): Promise<string | null> {
    const inv = await tx.invoice.findUnique({
      where: { id: invoiceId },
      include: { lease: { select: { status: true } } },
    });
    if (!inv || inv.type !== 'RENT' || inv.status === 'VOID') return null;
    if (!LIVE_LEASE_STATUSES.includes(inv.lease.status)) return null;
    const balance = toCents(inv.amount) - toCents(inv.paid);
    if (balance <= 0) return null;
    const existing = await tx.penalty.findUnique({ where: { invoiceId_date: { invoiceId, date: dbDate(date) } }, select: { id: true } });
    if (existing) return null;
    const accrued = await tx.penalty.aggregate({ where: { invoiceId }, _sum: { amount: true } });
    const amountCents = penaltyForDay({
      daysOverdue: diffDays(date, isoDate(inv.dueDate)),
      rentBalanceCents: balance,
      invoiceAmountCents: toCents(inv.amount),
      accruedCents: toCents(accrued._sum.amount),
      rateBps: rules.penaltyRateBps,
      graceDays: rules.penaltyGraceDays,
      capPct: rules.penaltyCapPct,
    });
    if (amountCents <= 0) return null;
    const at = colomboAt(date, '01:00:00');
    const penalty = await tx.penalty.create({
      data: {
        leaseId: inv.leaseId,
        invoiceId,
        date: dbDate(date),
        overdueBase: fromCents(balance),
        rateBps: rules.penaltyRateBps,
        amount: fromCents(amountCents),
        status: 'ACCRUED',
        createdAt: at,
      },
    });
    await this.postLedger(tx, {
      leaseId: inv.leaseId,
      type: 'PENALTY',
      debitCents: amountCents,
      description: `Late penalty ${inv.number} (${percentText(rules.penaltyRateBps)} of ${formatLkr(balance)})`,
      sourceType: 'PENALTY',
      sourceId: penalty.id,
      at,
    });
    return penalty.id;
  }

  /** Daily job: one penalty per overdue RENT invoice for `date`. Returns how many were charged. */
  async accruePenalties(prisma: PrismaClient, date: IsoDate): Promise<number> {
    const rules = await this.rules(prisma);
    const candidates = await prisma.invoice.findMany({
      where: {
        type: 'RENT',
        status: { notIn: ['VOID', 'PAID'] },
        dueDate: { lt: dbDate(addDays(date, -rules.penaltyGraceDays)) },
        lease: { status: { in: LIVE_LEASE_STATUSES } },
      },
      select: { id: true, leaseId: true },
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    });
    let charged = 0;
    for (const candidate of candidates) {
      const id = await prisma.$transaction(async (tx) => {
        await this.lockLease(tx, candidate.leaseId);
        return this.accrueInvoicePenalty(tx, candidate.id, date, rules);
      });
      if (id) charged++;
    }
    return charged;
  }

  async waivePenalty(tx: Tx, penaltyId: string, reason: string, actor: Actor, at: Date): Promise<void> {
    const found = await tx.penalty.findUnique({ where: { id: penaltyId }, select: { leaseId: true } });
    if (!found) throw Errors.notFound('Penalty');
    await this.lockLease(tx, found.leaseId);
    const penalty = await tx.penalty.findUniqueOrThrow({ where: { id: penaltyId } });
    if (penalty.status === 'WAIVED') throw Errors.conflict('Penalty is already waived');
    if (penalty.status === 'PAID') throw Errors.conflict('A paid penalty cannot be waived');
    const waived = toCents(penalty.amount) - toCents(penalty.paid);
    await tx.penalty.update({
      where: { id: penaltyId },
      data: { status: 'WAIVED', waivedById: actor.id, waiveReason: reason, waivedAt: at },
    });
    await this.postLedger(tx, {
      leaseId: penalty.leaseId,
      type: 'WAIVER',
      creditCents: waived,
      description: `Penalty waived: ${reason}`,
      sourceType: 'PENALTY',
      sourceId: penalty.id,
      at,
    });
  }

  // -------------------------------------------------------------------------
  // Rent revisions (4.2)
  // -------------------------------------------------------------------------

  /** Records a revision and applies it to the lease rent. Does not move nextRevisionDate. */
  async createRevision(tx: Tx, leaseId: string, effectiveDate: IsoDate, rateBps: number, at: Date): Promise<string> {
    const lease = await tx.lease.findUniqueOrThrow({ where: { id: leaseId }, select: { monthlyRent: true } });
    const oldRentCents = toCents(lease.monthlyRent);
    const newRentCents = revisedRent(oldRentCents, rateBps);
    const revision = await tx.rentRevision.create({
      data: {
        leaseId,
        effectiveDate: dbDate(effectiveDate),
        oldRent: fromCents(oldRentCents),
        newRent: fromCents(newRentCents),
        rateBps,
        noticeSentAt: at,
        createdAt: at,
      },
    });
    await tx.lease.update({ where: { id: leaseId }, data: { monthlyRent: fromCents(newRentCents) } });
    return revision.id;
  }

  /**
   * Daily job: every ACTIVE lease whose anniversary is due gets its revision, catching up missed
   * years one by one. Leases ending before the anniversary are never revised.
   */
  async applyRentRevisions(prisma: PrismaClient, date: IsoDate): Promise<string[]> {
    const rules = await this.rules(prisma);
    const due = await prisma.lease.findMany({
      where: { status: 'ACTIVE', nextRevisionDate: { lte: dbDate(date) } },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    const created: string[] = [];
    for (const { id } of due) {
      const ids = await prisma.$transaction(async (tx) => {
        await this.lockLease(tx, id);
        const lease = await tx.lease.findUniqueOrThrow({ where: { id } });
        const made: string[] = [];
        let next = isoDate(lease.nextRevisionDate);
        const end = isoDate(lease.endDate);
        if (lease.status !== 'ACTIVE') return made;
        while (next <= date && next <= end) {
          const exists = await tx.rentRevision.findUnique({
            where: { leaseId_effectiveDate: { leaseId: id, effectiveDate: dbDate(next) } },
            select: { id: true },
          });
          if (!exists) {
            made.push(await this.createRevision(tx, id, next, lease.rentIncreaseBps ?? rules.rentIncreaseBps, colomboAt(next, '01:30:00')));
          }
          next = addMonths(next, 12);
        }
        if (next !== isoDate(lease.nextRevisionDate)) {
          await tx.lease.update({ where: { id }, data: { nextRevisionDate: dbDate(next) } });
        }
        return made;
      });
      created.push(...ids);
    }
    return created;
  }

  // -------------------------------------------------------------------------
  // Payments (4.4) and reversal (D15)
  // -------------------------------------------------------------------------

  async recordPayment(tx: Tx, input: RecordPaymentInput, today: IsoDate): Promise<{ paymentId: string; receiptId: string | null }> {
    await this.lockLease(tx, input.leaseId);
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
      throw Errors.invalid('Amount must be a positive whole number of cents', { amountCents: ['Enter an amount above zero'] });
    }
    const charges = await this.outstandingCharges(tx, input.leaseId);

    let planned: { charge: Charge; amountCents: Cents }[];
    let unallocatedCents: Cents;
    if (input.mode === 'MANUAL') {
      const manual = input.allocations ?? [];
      const total = manual.reduce((sum, a) => sum + a.amountCents, 0);
      if (total > input.amountCents) {
        throw Errors.invalid('Allocations exceed the payment amount', { allocations: ['Total allocated is more than the payment'] });
      }
      const seen = new Set<string>();
      planned = manual.map((a) => {
        const targetId = a.targetType === 'PENALTY' ? a.penaltyId : a.invoiceId;
        const charge = charges.find((c) => c.targetType === a.targetType && c.id === targetId);
        if (!charge) {
          throw Errors.invalid('An allocation target is not payable on this lease', { allocations: ['Choose an unpaid charge on this lease'] });
        }
        if (seen.has(charge.id)) {
          throw Errors.invalid(`${charge.label} is listed twice`, { allocations: ['Each charge can appear only once'] });
        }
        seen.add(charge.id);
        if (a.amountCents <= 0 || a.amountCents > charge.outstandingCents) {
          throw Errors.invalid(`Allocation to ${charge.label} must be between 1 and ${charge.outstandingCents} cents`, {
            allocations: [`Enter at most ${formatLkr(charge.outstandingCents)} for ${charge.label}`],
          });
        }
        return { charge, amountCents: a.amountCents };
      });
      unallocatedCents = input.amountCents - total;
    } else {
      const result = allocateOldestFirst(charges, input.amountCents);
      planned = result.allocations;
      unallocatedCents = result.unallocatedCents;
    }

    const payment = await tx.payment.create({
      data: {
        leaseId: input.leaseId,
        amount: fromCents(input.amountCents),
        method: input.method,
        reference: input.reference,
        paidAt: input.paidAt,
        recordedById: input.recordedById,
        unallocated: fromCents(unallocatedCents),
        status: 'POSTED',
      },
    });
    for (const [index, { charge, amountCents }] of planned.entries()) {
      await tx.paymentAllocation.create({
        data: {
          paymentId: payment.id,
          targetType: charge.targetType,
          invoiceId: charge.targetType === 'INVOICE' ? charge.id : null,
          penaltyId: charge.targetType === 'PENALTY' ? charge.id : null,
          targetLabel: charge.label,
          amount: fromCents(amountCents),
          creditApplied: false,
          // One millisecond apart, so lists keep the order the money was applied in.
          createdAt: new Date(input.paidAt.getTime() + index),
        },
      });
      if (charge.targetType === 'INVOICE') {
        const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: charge.id } });
        await this.saveInvoiceFigures(tx, invoice, toCents(invoice.paid) + amountCents, today);
      } else {
        await this.changePenaltyPaid(tx, charge.id, amountCents);
      }
    }
    await this.postLedger(tx, {
      leaseId: input.leaseId,
      type: 'PAYMENT',
      creditCents: input.amountCents,
      description: `Payment ${methodWords(input.method)}${input.reference ? ` ref ${input.reference}` : ''}`,
      sourceType: 'PAYMENT',
      sourceId: payment.id,
      at: input.paidAt,
    });
    if (input.noReceipt) return { paymentId: payment.id, receiptId: null };
    const number = await this.sequences.next(tx, 'RCT', Number(colomboDateOf(input.paidAt).slice(0, 4)));
    const receipt = await tx.receipt.create({ data: { number, paymentId: payment.id, issuedAt: input.paidAt } });
    return { paymentId: payment.id, receiptId: receipt.id };
  }

  private async changePenaltyPaid(tx: Tx, penaltyId: string, deltaCents: Cents): Promise<void> {
    const penalty = await tx.penalty.findUniqueOrThrow({ where: { id: penaltyId } });
    const paid = toCents(penalty.paid) + deltaCents;
    const amount = toCents(penalty.amount);
    const status = penalty.status === 'WAIVED' ? 'WAIVED' : paid >= amount ? 'PAID' : paid > 0 ? 'PARTLY_PAID' : 'ACCRUED';
    await tx.penalty.update({ where: { id: penaltyId }, data: { paid: fromCents(paid), status } });
  }

  /**
   * Reverses a payment (D15): a REVERSAL debit for the full amount, every allocation taken back
   * (credit it gave to later invoices included), the receipt marked REVERSED. A bounced cheque also
   * backfills the late penalties for the days the invoices looked paid, up to yesterday.
   */
  async reversePayment(
    tx: Tx,
    paymentId: string,
    input: { reason: string; reasonType: ReversalReasonType; actor: Actor; at: Date; today: IsoDate },
  ): Promise<void> {
    const found = await tx.payment.findUnique({ where: { id: paymentId }, select: { leaseId: true } });
    if (!found) throw Errors.notFound('Payment');
    await this.lockLease(tx, found.leaseId);
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { allocations: true, receipt: true },
    });
    if (payment.status === 'REVERSED') throw Errors.conflict('Payment is already reversed');
    if (payment.method === 'DEPOSIT_ADJUSTMENT') {
      throw Errors.conflict('Deposit adjustments are part of a settlement and cannot be reversed');
    }
    const paidDate = colomboDateOf(payment.paidAt);
    const looksPaidFrom = new Map<string, IsoDate>();
    for (const a of payment.allocations) {
      const amountCents = toCents(a.amount);
      if (a.targetType === 'INVOICE' && a.invoiceId) {
        const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: a.invoiceId } });
        await this.saveInvoiceFigures(tx, invoice, toCents(invoice.paid) - amountCents, input.today);
        const from = a.creditApplied ? isoDate(invoice.issueDate) : paidDate;
        const known = looksPaidFrom.get(invoice.id);
        if (!known || from < known) looksPaidFrom.set(invoice.id, from);
      } else if (a.penaltyId) {
        await this.changePenaltyPaid(tx, a.penaltyId, -amountCents);
      }
    }
    await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: 'REVERSED',
        reversedAt: input.at,
        reversedById: input.actor.id,
        reverseReason: input.reason,
        reverseReasonType: input.reasonType,
        unallocated: fromCents(0),
      },
    });
    if (payment.receipt) await tx.receipt.update({ where: { id: payment.receipt.id }, data: { status: 'REVERSED' } });
    await this.postLedger(tx, {
      leaseId: payment.leaseId,
      type: 'REVERSAL',
      debitCents: toCents(payment.amount),
      description: `Payment reversed${payment.receipt ? ` (${payment.receipt.number})` : ''}: ${input.reason}`,
      sourceType: 'PAYMENT',
      sourceId: payment.id,
      at: input.at,
    });
    if (input.reasonType !== 'CHEQUE_BOUNCED') return;
    const rules = await this.rules(tx);
    for (const [invoiceId, start] of looksPaidFrom) {
      for (let day = start; day < input.today; day = addDays(day, 1)) {
        await this.accrueInvoicePenalty(tx, invoiceId, day, rules);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Status sync (job sync-statuses)
  // -------------------------------------------------------------------------

  /** Re-derives stored invoice statuses for `today` (OVERDUE flips). Returns rows changed. */
  async syncInvoiceStatuses(db: Tx | PrismaClient, today: IsoDate): Promise<number> {
    return db.$executeRaw`
      UPDATE "Invoice" SET "status" = s.next::"InvoiceStatus"
      FROM (
        SELECT "id",
          CASE
            WHEN "paid" >= "amount" THEN 'PAID'
            WHEN "dueDate" < ${dbDate(today)}::date THEN 'OVERDUE'
            WHEN "paid" > 0 THEN 'PARTLY_PAID'
            WHEN "sentAt" IS NOT NULL THEN 'SENT'
            ELSE 'DRAFT'
          END AS next
        FROM "Invoice" WHERE "status" <> 'VOID'
      ) s
      WHERE "Invoice"."id" = s."id" AND "Invoice"."status"::text <> s.next`;
  }
}
