/**
 * Mock backend business logic. Every state change in the mock API goes through these
 * functions, and the seed data is produced by running them day by day, so the data
 * always obeys the rules in the Technical Proposal section 6.
 */
import { formatMoney } from "@/lib/utils/money";
import type {
  Cents,
  CostLine,
  CreateCostLineRequest,
  CreateInvoiceRequest,
  CreateMaintenanceJobRequest,
  DepositSettlement,
  FileRef,
  Id,
  Inspection,
  InspectionLine,
  InspectionType,
  Invoice,
  IsoDate,
  IsoDateTime,
  Lease,
  LeaseBalance,
  MaintenanceJob,
  ManualAllocation,
  Payment,
  PaymentAllocation,
  PaymentDetail,
  PaymentMethod,
  Penalty,
  Receipt,
  RentRevision,
  ReversalReasonType,
  Signature,
  SignerType,
  SignatureSubject,
  UpdateInspectionLineRequest,
} from "@/lib/api/types";
import {
  addDays,
  addMonths,
  dateOf,
  diffDays,
  firstOfMonth,
  isoAt,
  lastOfMonth,
} from "../util/dates";
import { addAudit, nextId, nextNumber, notify, postLedger, type Db } from "./db";
import {
  allocateOldestFirst,
  damageDeduction,
  deriveInvoiceStatus,
  penaltyForDay,
  revisedRent,
  settlementRefund,
  type Charge,
} from "./rules";

// ---------------------------------------------------------------------------
// Errors and lookups
// ---------------------------------------------------------------------------

export class DomainError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly errors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const notFound = (what: string) => new DomainError(404, "NOT_FOUND", `${what} not found`);
export const invalid = (message: string, errors?: Record<string, string[]>) =>
  new DomainError(422, "VALIDATION_FAILED", message, errors);
export const conflict = (message: string) => new DomainError(409, "CONFLICT", message);

export function mustFind<T extends { id: Id }>(list: readonly T[], id: Id, label: string): T {
  const found = list.find((item) => item.id === id);
  if (!found) throw notFound(label);
  return found;
}

const LIVE_LEASE = new Set(["ACTIVE", "MOVE_OUT", "EXPIRED"]);

/** The lease currently occupying a unit, if any. */
export function activeLeaseForUnit(db: Db, unitId: Id): Lease | undefined {
  return db.leases.find((l) => l.unitId === unitId && LIVE_LEASE.has(l.status));
}

/** Registers a stored file. Without an explicit url it is served by GET /files/{id}. */
export function registerFile(
  db: Db,
  input: { name: string; contentType: string; sizeBytes: number; url?: string },
): FileRef {
  const id = nextId(db, "file");
  const file: FileRef = {
    id,
    name: input.name,
    contentType: input.contentType,
    sizeBytes: input.sizeBytes,
    url: input.url ?? `/api/v1/files/${id}`,
  };
  db.files.push(file);
  return file;
}

// ---------------------------------------------------------------------------
// Invoices, charges and balances
// ---------------------------------------------------------------------------

export function syncInvoice(inv: Invoice, today: IsoDate): void {
  inv.balanceCents = inv.status === "VOID" ? 0 : inv.amountCents - inv.paidCents;
  inv.status = deriveInvoiceStatus({
    current: inv.status,
    amountCents: inv.amountCents,
    paidCents: inv.paidCents,
    dueDate: inv.dueDate,
    today,
    sent: inv.sentAt !== null,
  });
}

function syncPenalty(p: Penalty): void {
  if (p.status === "WAIVED") return;
  p.status = p.paidCents >= p.amountCents ? "PAID" : p.paidCents > 0 ? "PARTLY_PAID" : "ACCRUED";
}

function leaseRefs(lease: Lease) {
  return { leaseId: lease.id, unitNo: lease.unitNo, tenantName: lease.tenantName };
}

/** Everything on a lease that a payment could clear. */
export function outstandingCharges(db: Db, leaseId: Id): Charge[] {
  const charges: Charge[] = [];
  for (const p of db.penalties) {
    if (p.leaseId !== leaseId || p.status === "WAIVED") continue;
    const outstandingCents = p.amountCents - p.paidCents;
    if (outstandingCents > 0) {
      charges.push({
        kind: "PENALTY",
        targetType: "PENALTY",
        id: p.id,
        date: p.date,
        outstandingCents,
        label: `Penalty ${p.invoiceNumber} ${p.date}`,
      });
    }
  }
  for (const inv of db.invoices) {
    if (inv.leaseId !== leaseId || inv.status === "VOID") continue;
    const outstandingCents = inv.amountCents - inv.paidCents;
    if (outstandingCents <= 0) continue;
    charges.push({
      kind: inv.type === "RENT" ? "RENT" : inv.type === "MAINTENANCE" ? "MAINTENANCE" : "PENALTY",
      targetType: "INVOICE",
      id: inv.id,
      date: inv.dueDate,
      outstandingCents,
      label: inv.type === "RENT" ? `Rent ${inv.period ?? inv.number}` : inv.description,
    });
  }
  return charges;
}

export function leaseBalance(db: Db, leaseId: Id): LeaseBalance {
  let rentDueCents = 0;
  let maintenanceDueCents = 0;
  let penaltiesDueCents = 0;
  for (const c of outstandingCharges(db, leaseId)) {
    if (c.kind === "RENT") rentDueCents += c.outstandingCents;
    else if (c.kind === "MAINTENANCE") maintenanceDueCents += c.outstandingCents;
    else penaltiesDueCents += c.outstandingCents;
  }
  const entries = db.ledger.filter((e) => e.leaseId === leaseId);
  const ledgerBalanceCents = entries.length > 0 ? entries[entries.length - 1].balanceAfterCents : 0;
  return {
    leaseId,
    rentDueCents,
    penaltiesDueCents,
    maintenanceDueCents,
    totalOutstandingCents: rentDueCents + penaltiesDueCents + maintenanceDueCents,
    creditCents: Math.max(0, -ledgerBalanceCents),
    ledgerBalanceCents,
    overdueInvoiceCount: db.invoices.filter((i) => i.leaseId === leaseId && i.status === "OVERDUE")
      .length,
  };
}

/**
 * Rent that applies to an invoice due on `date`. A revision applies from the first invoice due on
 * or after the anniversary, so an invoice generated before the anniversary day (billing day is
 * earlier than the due date) already carries the new rent. Does not change the lease: the daily
 * revision job records the revision on the anniversary itself.
 */
export function rentOnDate(db: Db, lease: Lease, date: IsoDate): Cents {
  let rent = lease.monthlyRentCents;
  if (lease.status !== "ACTIVE") return rent;
  const rateBps = lease.rentIncreaseBps ?? db.settings.rentIncreaseBps;
  let next = lease.nextRevisionDate;
  while (next <= date && next <= lease.endDate) {
    rent = revisedRent(rent, rateBps);
    next = addMonths(next, 12);
  }
  return rent;
}

/**
 * 6.1 Monthly invoicing. One rent invoice per live lease for the period, at the rent in effect on
 * the due date (see rentOnDate). Any account credit is applied to the invoice straight away.
 * Idempotent: running it again for the same period creates nothing new.
 */
export function generateInvoices(
  db: Db,
  period: string,
  issueDate: IsoDate,
  today: IsoDate,
): { created: Invoice[]; skipped: number } {
  const from = firstOfMonth(period);
  const to = lastOfMonth(period);
  const created: Invoice[] = [];
  let skipped = 0;
  for (const lease of db.leases) {
    if (!LIVE_LEASE.has(lease.status)) continue;
    const coversPeriod =
      lease.startDate <= to &&
      (lease.moveOutDate
        ? lease.moveOutDate >= from
        : lease.endDate >= from || lease.status === "EXPIRED");
    if (!coversPeriod) continue;
    const exists = db.invoices.some(
      (i) =>
        i.leaseId === lease.id && i.type === "RENT" && i.period === period && i.status !== "VOID",
    );
    if (exists) {
      skipped++;
      continue;
    }
    const dueDate = `${period}-${String(lease.dueDay).padStart(2, "0")}`;
    created.push(
      createInvoice(
        db,
        lease,
        {
          leaseId: lease.id,
          type: "RENT",
          period,
          description: `Monthly rent ${period}`,
          amountCents: rentOnDate(db, lease, dueDate),
          issueDate,
          dueDate,
        },
        today,
        true,
      ),
    );
  }
  return { created, skipped };
}

export function createInvoice(
  db: Db,
  lease: Lease,
  input: CreateInvoiceRequest & { maintenanceJobId?: Id },
  today: IsoDate,
  sent: boolean,
): Invoice {
  const invoice: Invoice = {
    id: nextId(db, "inv"),
    number: nextNumber(db, "INV", input.issueDate.slice(0, 4)),
    leaseId: lease.id,
    tenantId: lease.tenantId,
    tenantName: lease.tenantName,
    unitNo: lease.unitNo,
    type: input.type,
    period: input.period ?? null,
    description: input.description,
    amountCents: input.amountCents,
    paidCents: 0,
    balanceCents: input.amountCents,
    issueDate: input.issueDate,
    dueDate: input.dueDate,
    status: sent ? "SENT" : "DRAFT",
    sentAt: sent ? isoAt(input.issueDate, "06:00:00") : null,
    maintenanceJobId: input.maintenanceJobId ?? null,
  };
  syncInvoice(invoice, today);
  db.invoices.push(invoice);
  postLedger(db, {
    leaseId: lease.id,
    type: "INVOICE",
    debitCents: invoice.amountCents,
    description: `${invoice.number} ${invoice.description}`,
    sourceRef: { type: "INVOICE", id: invoice.id },
    date: input.issueDate,
    time: "00:30:00",
  });
  applyCredit(db, invoice, today);
  return invoice;
}

/**
 * Overpayment credit: money a tenant paid beyond what was owed stays on the payment as
 * unallocated. When a new invoice is created it is applied automatically, oldest payment first.
 * No money moves on the ledger (the credit is already inside the running balance), so an
 * informational CREDIT_APPLIED row records it. Reversing the payment undoes it.
 */
export function applyCredit(db: Db, invoice: Invoice, today: IsoDate): Cents {
  let remaining = invoice.amountCents;
  let applied = 0;
  const sources = db.payments
    .filter((p) => p.leaseId === invoice.leaseId && p.status === "POSTED" && p.unallocatedCents > 0)
    .sort((a, b) => a.paidAt.localeCompare(b.paidAt) || a.id.localeCompare(b.id));
  for (const payment of sources) {
    if (remaining <= 0) break;
    const amountCents = Math.min(remaining, payment.unallocatedCents);
    db.allocations.push({
      id: nextId(db, "alc"),
      paymentId: payment.id,
      targetType: "INVOICE",
      invoiceId: invoice.id,
      penaltyId: null,
      targetLabel:
        invoice.type === "RENT" ? `Rent ${invoice.period ?? invoice.number}` : invoice.description,
      amountCents,
      creditApplied: true,
    });
    payment.unallocatedCents -= amountCents;
    payment.allocatedCents += amountCents;
    remaining -= amountCents;
    applied += amountCents;
  }
  if (applied > 0) {
    invoice.paidCents += applied;
    syncInvoice(invoice, today);
    postLedger(db, {
      leaseId: invoice.leaseId,
      type: "CREDIT_APPLIED",
      description: `Credit applied to ${invoice.number}: ${formatMoney(applied)}`,
      sourceRef: { type: "INVOICE", id: invoice.id },
      date: invoice.issueDate,
      time: "00:31:00",
    });
  }
  return applied;
}

export function voidInvoice(
  db: Db,
  invoice: Invoice,
  reason: string,
  date: IsoDate,
  today: IsoDate,
): Invoice {
  if (invoice.status === "VOID") throw conflict("Invoice is already void");
  if (invoice.paidCents > 0)
    throw conflict("Reverse the payment allocations before voiding a paid invoice");
  const outstanding = invoice.amountCents - invoice.paidCents;
  invoice.status = "VOID";
  syncInvoice(invoice, today);
  postLedger(db, {
    leaseId: invoice.leaseId,
    type: "REVERSAL",
    creditCents: outstanding,
    description: `Void ${invoice.number}: ${reason}`,
    sourceRef: { type: "INVOICE", id: invoice.id },
    date,
    time: "10:00:00",
  });
  return invoice;
}

// ---------------------------------------------------------------------------
// Penalties (6.3)
// ---------------------------------------------------------------------------

const penaltyKeys = new WeakMap<Db, Set<string>>();

function penaltyKeySet(db: Db): Set<string> {
  let keys = penaltyKeys.get(db);
  if (!keys) {
    keys = new Set(db.penalties.map((p) => `${p.invoiceId}|${p.date}`));
    penaltyKeys.set(db, keys);
  }
  return keys;
}

/**
 * Daily job: posts one penalty per overdue rent invoice for `date`. Simple and never on penalties:
 * daily_penalty = round(unpaid rent x rate), after the grace days, capped per invoice.
 * Idempotent per invoice per day.
 */
export function accruePenalties(db: Db, date: IsoDate): Penalty[] {
  const created: Penalty[] = [];
  for (const inv of db.invoices) {
    const penalty = accrueInvoicePenalty(db, inv, date);
    if (penalty) created.push(penalty);
  }
  return created;
}

/** One invoice, one day. Returns null when nothing is charged (see accruePenalties). */
function accrueInvoicePenalty(db: Db, inv: Invoice, date: IsoDate): Penalty | null {
  const { penaltyRateBps, penaltyGraceDays, penaltyCapPct } = db.settings;
  const keys = penaltyKeySet(db);
  {
    if (inv.type !== "RENT" || inv.status === "VOID") return null;
    const lease = db.leases.find((l) => l.id === inv.leaseId);
    if (
      !lease ||
      (lease.status !== "ACTIVE" && lease.status !== "MOVE_OUT" && lease.status !== "EXPIRED")
    )
      return null;
    const balance = inv.amountCents - inv.paidCents;
    if (balance <= 0) return null;
    const key = `${inv.id}|${date}`;
    if (keys.has(key)) return null;

    const own = db.penalties.filter((p) => p.invoiceId === inv.id);
    const base = balance;
    const amountCents = penaltyForDay({
      daysOverdue: diffDays(date, inv.dueDate),
      rentBalanceCents: base,
      invoiceAmountCents: inv.amountCents,
      accruedCents: own.reduce((sum, p) => sum + p.amountCents, 0),
      rateBps: penaltyRateBps,
      graceDays: penaltyGraceDays,
      capPct: penaltyCapPct,
    });
    if (amountCents <= 0) return null;

    const penalty: Penalty = {
      id: nextId(db, "pen"),
      leaseId: lease.id,
      tenantName: lease.tenantName,
      unitNo: lease.unitNo,
      invoiceId: inv.id,
      invoiceNumber: inv.number,
      date,
      overdueBaseCents: base,
      rateBps: penaltyRateBps,
      amountCents,
      paidCents: 0,
      status: "ACCRUED",
      waivedById: null,
      waiveReason: null,
      waivedAt: null,
    };
    db.penalties.push(penalty);
    keys.add(key);
    postLedger(db, {
      leaseId: lease.id,
      type: "PENALTY",
      debitCents: amountCents,
      description: `Late penalty ${inv.number} (${penaltyRateBps / 100}% of ${formatMoney(base)})`,
      sourceRef: { type: "PENALTY", id: penalty.id },
      date,
      time: "01:00:00",
    });
    return penalty;
  }
}

export function waivePenalty(
  db: Db,
  penalty: Penalty,
  reason: string,
  user: { id: Id; name: string },
  at: IsoDateTime,
): Penalty {
  if (penalty.status === "WAIVED") throw conflict("Penalty is already waived");
  if (penalty.status === "PAID") throw conflict("A paid penalty cannot be waived");
  const waived = penalty.amountCents - penalty.paidCents;
  penalty.status = "WAIVED";
  penalty.waivedById = user.id;
  penalty.waiveReason = reason;
  penalty.waivedAt = at;
  postLedger(db, {
    leaseId: penalty.leaseId,
    type: "WAIVER",
    creditCents: waived,
    description: `Penalty waived: ${reason}`,
    sourceRef: { type: "PENALTY", id: penalty.id },
    date: dateOf(at),
    time: at.slice(11, 19),
  });
  return penalty;
}

// ---------------------------------------------------------------------------
// Rent revisions (6.2)
// ---------------------------------------------------------------------------

/**
 * Daily job: on each lease anniversary the rent rises by the configured rate (default 10%,
 * overridable per lease). The new rent applies to invoices generated after the anniversary.
 * Leases that end before the anniversary are not revised.
 */
export function applyRentRevisions(db: Db, date: IsoDate): RentRevision[] {
  const created: RentRevision[] = [];
  for (const lease of db.leases) {
    if (lease.status !== "ACTIVE") continue;
    while (lease.nextRevisionDate <= date && lease.nextRevisionDate <= lease.endDate) {
      const rateBps = lease.rentIncreaseBps ?? db.settings.rentIncreaseBps;
      created.push(createRevision(db, lease, lease.nextRevisionDate, rateBps));
      lease.nextRevisionDate = addMonths(lease.nextRevisionDate, 12);
    }
  }
  return created;
}

export function createRevision(
  db: Db,
  lease: Lease,
  effectiveDate: IsoDate,
  rateBps: number,
): RentRevision {
  const oldRentCents = lease.monthlyRentCents;
  const newRentCents = revisedRent(oldRentCents, rateBps);
  const id = nextId(db, "rev");
  const revision: RentRevision = {
    id,
    leaseId: lease.id,
    unitNo: lease.unitNo,
    tenantName: lease.tenantName,
    effectiveDate,
    oldRentCents,
    newRentCents,
    rateBps,
    noticeDocument: registerFile(db, {
      name: `Rent revision notice ${lease.unitNo} ${effectiveDate}.pdf`,
      contentType: "application/pdf",
      sizeBytes: 31_400,
      url: `/api/v1/rent-revisions/${id}/notice/pdf`,
    }),
    noticeSentAt: isoAt(effectiveDate, "01:30:00"),
    createdAt: isoAt(effectiveDate, "01:30:00"),
  };
  lease.monthlyRentCents = newRentCents;
  db.revisions.push(revision);
  const tenant = db.tenants.find((t) => t.id === lease.tenantId);
  if (tenant) {
    notify(db, {
      event: "RENT_REVISION_NOTICE",
      channel: "EMAIL",
      tenant,
      date: effectiveDate,
      relatedRef: { type: "RENT_REVISION", id },
      vars: {
        tenantName: tenant.fullName,
        unitNo: lease.unitNo,
        oldRent: formatMoney(oldRentCents),
        newRent: formatMoney(newRentCents),
        effectiveDate,
      },
    });
  }
  return revision;
}

// ---------------------------------------------------------------------------
// Payments and allocation (6.4)
// ---------------------------------------------------------------------------

export interface RecordPaymentInput {
  leaseId: Id;
  amountCents: Cents;
  method: PaymentMethod;
  reference: string | null;
  paidAt: IsoDateTime;
  mode: "AUTO" | "MANUAL";
  allocations?: ManualAllocation[];
  recordedBy: { id: Id; name: string };
  /** Skip the receipt (system generated deposit adjustments). */
  noReceipt?: boolean;
}

/** Records a payment, allocates it, posts the ledger credit and issues the receipt. */
export function recordPayment(
  db: Db,
  input: RecordPaymentInput,
): { payment: PaymentDetail; receipt: Receipt | null } {
  const lease = mustFind(db.leases, input.leaseId, "Lease");
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw invalid("Amount must be a positive whole number of cents", {
      amountCents: ["Enter an amount above zero"],
    });
  }
  const charges = outstandingCharges(db, lease.id);
  const paidDate = dateOf(input.paidAt);

  let planned: { charge: Charge; amountCents: Cents }[];
  let unallocatedCents: Cents;
  if (input.mode === "MANUAL") {
    const manual = input.allocations ?? [];
    const total = manual.reduce((sum, a) => sum + a.amountCents, 0);
    if (total > input.amountCents) {
      throw invalid("Allocations exceed the payment amount", {
        allocations: ["Total allocated is more than the payment"],
      });
    }
    planned = manual.map((a) => {
      const targetId = a.targetType === "PENALTY" ? a.penaltyId : a.invoiceId;
      const charge = charges.find((c) => c.targetType === a.targetType && c.id === targetId);
      if (!charge) throw invalid("An allocation target is not payable on this lease");
      if (a.amountCents <= 0 || a.amountCents > charge.outstandingCents) {
        throw invalid(
          `Allocation to ${charge.label} must be between 1 and ${charge.outstandingCents} cents`,
        );
      }
      return { charge, amountCents: a.amountCents };
    });
    unallocatedCents = input.amountCents - total;
  } else {
    const result = allocateOldestFirst(charges, input.amountCents);
    planned = result.allocations;
    unallocatedCents = result.unallocatedCents;
  }

  const paymentId = nextId(db, "pay");
  const allocations: PaymentAllocation[] = [];
  for (const { charge, amountCents } of planned) {
    const allocation: PaymentAllocation = {
      id: nextId(db, "alc"),
      paymentId,
      targetType: charge.targetType,
      invoiceId: charge.targetType === "INVOICE" ? charge.id : null,
      penaltyId: charge.targetType === "PENALTY" ? charge.id : null,
      targetLabel: charge.label,
      amountCents,
      creditApplied: false,
    };
    allocations.push(allocation);
    if (charge.targetType === "INVOICE") {
      const invoice = mustFind(db.invoices, charge.id, "Invoice");
      invoice.paidCents += amountCents;
      syncInvoice(invoice, paidDate);
    } else {
      const penalty = mustFind(db.penalties, charge.id, "Penalty");
      penalty.paidCents += amountCents;
      syncPenalty(penalty);
    }
  }
  db.allocations.push(...allocations);

  const payment: Payment = {
    id: paymentId,
    ...leaseRefs(lease),
    tenantId: lease.tenantId,
    amountCents: input.amountCents,
    method: input.method,
    reference: input.reference,
    paidAt: input.paidAt,
    recordedById: input.recordedBy.id,
    recordedByName: input.recordedBy.name,
    receiptId: null,
    allocatedCents: input.amountCents - unallocatedCents,
    unallocatedCents,
    status: "POSTED",
    reversedAt: null,
    reversedById: null,
    reversedByName: null,
    reverseReason: null,
    reverseReasonType: null,
  };
  db.payments.push(payment);
  postLedger(db, {
    leaseId: lease.id,
    type: "PAYMENT",
    creditCents: input.amountCents,
    description: `Payment ${input.method.replace(/_/g, " ").toLowerCase()}${input.reference ? ` ref ${input.reference}` : ""}`,
    sourceRef: { type: "PAYMENT", id: paymentId },
    date: paidDate,
    time: input.paidAt.slice(11, 19),
  });

  let receipt: Receipt | null = null;
  if (!input.noReceipt) {
    receipt = {
      id: nextId(db, "rct"),
      number: nextNumber(db, "RCT", paidDate.slice(0, 4)),
      paymentId,
      leaseId: lease.id,
      tenantName: lease.tenantName,
      unitNo: lease.unitNo,
      amountCents: input.amountCents,
      method: input.method,
      issuedAt: input.paidAt,
      status: "ISSUED",
    };
    db.receipts.push(receipt);
    payment.receiptId = receipt.id;
    const tenant = db.tenants.find((t) => t.id === lease.tenantId);
    if (tenant) {
      notify(db, {
        event: "RECEIPT_ISSUED",
        channel: "EMAIL",
        tenant,
        date: paidDate,
        relatedRef: { type: "RECEIPT", id: receipt.id },
        vars: {
          tenantName: tenant.fullName,
          amount: formatMoney(input.amountCents),
          receiptNo: receipt.number,
          unitNo: lease.unitNo,
        },
      });
    }
  }
  return { payment: { ...payment, allocations }, receipt };
}

/**
 * Reverses a payment (bounced cheque, wrong tenant, keying error). Posts a REVERSAL debit for the
 * full amount, takes back every allocation the payment made (including credit it later gave to
 * new invoices) so the invoice and penalty balances come back, and voids the receipt. The payment
 * and receipt rows stay for the audit trail. Deposit adjustments belong to a settlement and
 * cannot be reversed here.
 */
export function reversePayment(
  db: Db,
  payment: Payment,
  reason: string,
  user: { id: Id; name: string },
  at: IsoDateTime,
  reasonType: ReversalReasonType = "OTHER",
): Payment {
  if (payment.status === "REVERSED") throw conflict("Payment is already reversed");
  if (payment.method === "DEPOSIT_ADJUSTMENT")
    throw conflict("Deposit adjustments are part of a settlement and cannot be reversed");
  const date = dateOf(at);
  const paidDate = dateOf(payment.paidAt);
  /** Rent invoices the payment had cleared, with the first day they looked paid because of it. */
  const looksPaidFrom = new Map<Id, IsoDate>();
  for (const a of db.allocations.filter((x) => x.paymentId === payment.id)) {
    if (a.targetType === "INVOICE" && a.invoiceId) {
      const invoice = mustFind(db.invoices, a.invoiceId, "Invoice");
      invoice.paidCents -= a.amountCents;
      syncInvoice(invoice, date);
      const from = a.creditApplied ? invoice.issueDate : paidDate;
      const known = looksPaidFrom.get(invoice.id);
      if (!known || from < known) looksPaidFrom.set(invoice.id, from);
    } else if (a.penaltyId) {
      const penalty = mustFind(db.penalties, a.penaltyId, "Penalty");
      penalty.paidCents -= a.amountCents;
      syncPenalty(penalty);
    }
  }
  payment.status = "REVERSED";
  payment.reversedAt = at;
  payment.reversedById = user.id;
  payment.reversedByName = user.name;
  payment.reverseReason = reason;
  payment.reverseReasonType = reasonType;
  payment.unallocatedCents = 0;
  const receipt = db.receipts.find((r) => r.paymentId === payment.id);
  if (receipt) receipt.status = "REVERSED";
  postLedger(db, {
    leaseId: payment.leaseId,
    type: "REVERSAL",
    debitCents: payment.amountCents,
    description: `Payment reversed${receipt ? ` (${receipt.number})` : ""}: ${reason}`,
    sourceRef: { type: "PAYMENT", id: payment.id },
    date,
    time: at.slice(11, 19),
  });
  if (reasonType === "CHEQUE_BOUNCED") backfillPenalties(db, looksPaidFrom, date);
  return payment;
}

/**
 * A bounced cheque means the invoice was never really paid, so the late penalties the daily job
 * skipped while it looked paid are charged now, one per day from the day it looked paid up to
 * yesterday (today is left to the normal daily job). Each day follows the usual rules: grace
 * days, the unpaid rent as the base and the per invoice cap. Days that already have a penalty are
 * skipped, so it is safe to run twice. Other reversal reasons never backfill.
 */
function backfillPenalties(db: Db, from: Map<Id, IsoDate>, today: IsoDate): void {
  for (const [invoiceId, start] of from) {
    const inv = mustFind(db.invoices, invoiceId, "Invoice");
    for (let day = start; day < today; day = addDays(day, 1)) {
      accrueInvoicePenalty(db, inv, day);
    }
  }
}

/** Reminders and overdue notices, run daily. */
export function sendReminders(db: Db, date: IsoDate): void {
  for (const inv of db.invoices) {
    if (inv.type !== "RENT" || inv.status === "VOID" || inv.paidCents >= inv.amountCents) continue;
    const lease = db.leases.find((l) => l.id === inv.leaseId);
    const tenant = lease && db.tenants.find((t) => t.id === lease.tenantId);
    if (!lease || !tenant || !LIVE_LEASE.has(lease.status)) continue;
    const offset = diffDays(inv.dueDate, date);
    const vars = {
      tenantName: tenant.fullName,
      unitNo: lease.unitNo,
      amount: formatMoney(inv.amountCents - inv.paidCents),
      dueDate: inv.dueDate,
      invoiceNo: inv.number,
    };
    const relatedRef = { type: "INVOICE", id: inv.id };
    const { daysBeforeDue, onDueDate, overdueEveryDays } = db.reminders;
    const overdueDay = -offset - 1;
    if (daysBeforeDue > 0 && offset === daysBeforeDue) {
      notify(db, { event: "PAYMENT_REMINDER", channel: "SMS", tenant, date, vars, relatedRef });
      notify(db, {
        event: "PAYMENT_REMINDER",
        channel: "WHATSAPP",
        tenant,
        date,
        vars,
        relatedRef,
      });
    } else if (offset === 0 && onDueDate) {
      notify(db, { event: "PAYMENT_DUE_TODAY", channel: "SMS", tenant, date, vars, relatedRef });
    } else if (
      overdueDay >= 0 &&
      (overdueDay === 0 || (overdueEveryDays > 0 && overdueDay % overdueEveryDays === 0))
    ) {
      notify(db, { event: "OVERDUE_NOTICE", channel: "EMAIL", tenant, date, vars, relatedRef });
      notify(db, { event: "OVERDUE_NOTICE", channel: "SMS", tenant, date, vars, relatedRef });
    }
  }
}

/** Lease expiry alerts at 90, 60 and 30 days. */
export function sendExpiryAlerts(db: Db, date: IsoDate): void {
  for (const lease of db.leases) {
    if (lease.status !== "ACTIVE") continue;
    const left = diffDays(lease.endDate, date);
    const event =
      left === 90
        ? "LEASE_EXPIRY_90"
        : left === 60
          ? "LEASE_EXPIRY_60"
          : left === 30
            ? "LEASE_EXPIRY_30"
            : null;
    const tenant = db.tenants.find((t) => t.id === lease.tenantId);
    if (!event || !tenant) continue;
    const enabled = {
      LEASE_EXPIRY_90: "expiry90",
      LEASE_EXPIRY_60: "expiry60",
      LEASE_EXPIRY_30: "expiry30",
    } as const;
    if (!db.reminders[enabled[event]]) continue;
    notify(db, {
      event,
      channel: "EMAIL",
      tenant,
      date,
      relatedRef: { type: "LEASE", id: lease.id },
      vars: {
        tenantName: tenant.fullName,
        unitNo: lease.unitNo,
        endDate: lease.endDate,
        days: String(left),
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------

export function createMaintenanceJob(
  db: Db,
  input: CreateMaintenanceJobRequest,
  requestedById: Id | null,
  reportedAt: IsoDateTime,
): MaintenanceJob {
  const unit = mustFind(db.units, input.unitId, "Unit");
  const lease = activeLeaseForUnit(db, unit.id);
  const assignee = input.assignedToId
    ? mustFind(db.users, input.assignedToId, "Assigned user")
    : null;
  const job: MaintenanceJob = {
    id: nextId(db, "job"),
    number: nextNumber(db, "MJ", reportedAt.slice(0, 4), 4),
    unitId: unit.id,
    unitNo: unit.unitNo,
    leaseId: lease?.id ?? null,
    tenantName: lease?.tenantName ?? null,
    title: input.title,
    description: input.description,
    priority: input.priority,
    status: assignee ? "APPROVED" : "REQUESTED",
    chargeableToTenant: input.chargeableToTenant ?? false,
    assignedToId: assignee?.id ?? null,
    assignedToName: assignee?.name ?? null,
    requestedById,
    totalCostCents: 0,
    invoiceId: null,
    reportedAt,
    completedAt: null,
  };
  db.jobs.push(job);
  return job;
}

export function addCostLine(db: Db, job: MaintenanceJob, input: CreateCostLineRequest): CostLine {
  if (job.status === "CANCELLED") throw conflict("Cannot add costs to a cancelled job");
  if (job.invoiceId) throw conflict("The maintenance invoice has been issued, costs are locked");
  if (input.quantity <= 0 || input.unitCostCents < 0)
    throw invalid("Quantity and unit cost must be positive");
  const line: CostLine = {
    id: nextId(db, "cst"),
    jobId: job.id,
    type: input.type,
    description: input.description,
    quantity: input.quantity,
    unitCostCents: input.unitCostCents,
    totalCents: Math.round(input.quantity * input.unitCostCents),
  };
  db.costLines.push(line);
  job.totalCostCents = db.costLines
    .filter((c) => c.jobId === job.id)
    .reduce((sum, c) => sum + c.totalCents, 0);
  return line;
}

export function removeCostLine(db: Db, job: MaintenanceJob, lineId: Id): void {
  if (job.invoiceId) throw conflict("The maintenance invoice has been issued, costs are locked");
  const index = db.costLines.findIndex((c) => c.id === lineId && c.jobId === job.id);
  if (index < 0) throw notFound("Cost line");
  db.costLines.splice(index, 1);
  job.totalCostCents = db.costLines
    .filter((c) => c.jobId === job.id)
    .reduce((sum, c) => sum + c.totalCents, 0);
}

/**
 * Completing a job locks its costs. A chargeable job with a lease gets a maintenance invoice
 * (due in 14 days). A non chargeable job posts a Repairs expense for what it cost.
 */
export function completeJob(
  db: Db,
  job: MaintenanceJob,
  at: IsoDateTime,
  today: IsoDate,
  userId: Id,
): MaintenanceJob {
  if (job.status === "COMPLETED") throw conflict("Job is already completed");
  if (job.status === "CANCELLED") throw conflict("A cancelled job cannot be completed");
  job.status = "COMPLETED";
  job.completedAt = at;
  const date = dateOf(at);
  if (job.chargeableToTenant && job.leaseId && job.totalCostCents > 0 && !job.invoiceId) {
    generateMaintenanceInvoice(db, job, date, today);
  } else if (!job.chargeableToTenant && job.totalCostCents > 0) {
    const category = db.expenseCategories.find((c) => c.name === "Repairs");
    if (category) {
      db.expenses.push({
        id: nextId(db, "exp"),
        categoryId: category.id,
        categoryName: category.name,
        amountCents: job.totalCostCents,
        date,
        vendor: job.assignedToName ?? "Contractor",
        description: `${job.number} ${job.title} (unit ${job.unitNo})`,
        recurring: false,
        receiptFile: null,
        createdById: userId,
      });
    }
  }
  return job;
}

export function generateMaintenanceInvoice(
  db: Db,
  job: MaintenanceJob,
  date: IsoDate,
  today: IsoDate,
): Invoice {
  if (!job.leaseId) throw conflict("The job has no lease to bill");
  if (!job.chargeableToTenant) throw conflict("The job is not chargeable to the tenant");
  if (job.invoiceId) throw conflict("A maintenance invoice already exists for this job");
  if (job.totalCostCents <= 0) throw conflict("Add cost lines before invoicing");
  const lease = mustFind(db.leases, job.leaseId, "Lease");
  const invoice = createInvoice(
    db,
    lease,
    {
      leaseId: lease.id,
      type: "MAINTENANCE",
      description: `Maintenance ${job.number}: ${job.title}`,
      amountCents: job.totalCostCents,
      issueDate: date,
      dueDate: addDays(date, 14),
      maintenanceJobId: job.id,
    },
    today,
    true,
  );
  job.invoiceId = invoice.id;
  // Snapshot the cost lines so the invoice keeps its labour and material breakdown.
  for (const line of db.costLines.filter((c) => c.jobId === job.id)) {
    db.invoiceLines.push({
      id: nextId(db, "inl"),
      invoiceId: invoice.id,
      type: line.type,
      description: line.description,
      quantity: line.quantity,
      unitCostCents: line.unitCostCents,
      totalCents: line.totalCents,
    });
  }
  return invoice;
}

// ---------------------------------------------------------------------------
// Inspections
// ---------------------------------------------------------------------------

export function createInspection(
  db: Db,
  input: {
    leaseId: Id;
    type: InspectionType;
    date: IsoDate;
    inspectorId: Id;
    notes: string | null;
  },
  today: IsoDate,
): { inspection: Inspection; lines: InspectionLine[] } {
  const lease = mustFind(db.leases, input.leaseId, "Lease");
  const inspector = mustFind(db.users, input.inspectorId, "Inspector");
  const open = db.inspections.some(
    (i) => i.leaseId === lease.id && i.type === input.type && i.status !== "SIGNED",
  );
  if (open)
    throw conflict(
      `An unfinished ${input.type === "MOVE_IN" ? "move-in" : "move-out"} inspection already exists`,
    );
  const inspection: Inspection = {
    id: nextId(db, "ins"),
    leaseId: lease.id,
    unitId: lease.unitId,
    unitNo: lease.unitNo,
    tenantName: lease.tenantName,
    type: input.type,
    date: input.date,
    inspectorId: inspector.id,
    inspectorName: inspector.name,
    status: input.date > today ? "SCHEDULED" : "IN_PROGRESS",
    notes: input.notes,
    totalDeductionCents: 0,
  };
  db.inspections.push(inspection);
  // A move-out starts from what the move-in found, so the report compares like with like.
  const moveIn =
    input.type === "MOVE_OUT"
      ? [...db.inspections]
          .reverse()
          .find((i) => i.leaseId === lease.id && i.type === "MOVE_IN" && i.id !== inspection.id)
      : undefined;
  const moveInLines = moveIn ? db.inspectionLines.filter((l) => l.inspectionId === moveIn.id) : [];
  const lines: InspectionLine[] = db.inventory
    .filter((item) => item.unitId === lease.unitId)
    .map((item) => {
      const before = moveInLines.find((l) => l.itemId === item.id);
      const quantity = before ? before.quantityFound : item.quantity;
      return {
        id: nextId(db, "iln"),
        inspectionId: inspection.id,
        itemId: item.id,
        itemName: item.name,
        category: item.category,
        quantityExpected: quantity,
        quantityFound: quantity,
        condition: before ? before.condition : item.condition,
        photos: [],
        remarks: null,
        deductionCents: 0,
        replacementCostCents: item.replacementCostCents,
      };
    });
  db.inspectionLines.push(...lines);
  return { inspection, lines };
}

export function recalcInspection(db: Db, inspection: Inspection): void {
  inspection.totalDeductionCents =
    inspection.type === "MOVE_OUT"
      ? db.inspectionLines
          .filter((l) => l.inspectionId === inspection.id)
          .reduce((s, l) => s + l.deductionCents, 0)
      : 0;
}

export function updateInspectionLine(
  db: Db,
  inspection: Inspection,
  line: InspectionLine,
  patch: UpdateInspectionLineRequest,
): InspectionLine {
  if (inspection.status === "SIGNED") throw conflict("A signed inspection cannot be changed");
  if (patch.quantityFound !== undefined) {
    if (!Number.isInteger(patch.quantityFound) || patch.quantityFound < 0)
      throw invalid("Quantity found must be zero or more");
    line.quantityFound = patch.quantityFound;
  }
  if (patch.condition !== undefined) line.condition = patch.condition;
  if (patch.remarks !== undefined) line.remarks = patch.remarks;
  if (inspection.type === "MOVE_OUT") {
    if (patch.deductionCents !== undefined) {
      line.deductionCents = patch.deductionCents;
    } else if (patch.quantityFound !== undefined || patch.condition !== undefined) {
      const item = mustFind(db.inventory, line.itemId, "Inventory item");
      line.deductionCents = damageDeduction({
        quantityExpected: line.quantityExpected,
        quantityFound: line.quantityFound,
        condition: line.condition,
        replacementCostCents: item.replacementCostCents,
      });
    }
  }
  recalcInspection(db, inspection);
  return line;
}

export function completeInspection(db: Db, inspection: Inspection): Inspection {
  if (inspection.status === "COMPLETED" || inspection.status === "SIGNED")
    throw conflict("Inspection is already completed");
  inspection.status = "COMPLETED";
  recalcInspection(db, inspection);
  return inspection;
}

export function addSignature(
  db: Db,
  input: {
    subjectType: SignatureSubject;
    subjectId: Id;
    signerType: SignerType;
    signerName: string;
    imageDataUrl: string;
    at: IsoDateTime;
    ip: string;
  },
): Signature {
  const existing = db.signatures.find(
    (s) =>
      s.subjectType === input.subjectType &&
      s.subjectId === input.subjectId &&
      s.signerType === input.signerType,
  );
  if (existing) throw conflict(`The ${input.signerType.toLowerCase()} has already signed`);
  const signature: Signature = {
    id: nextId(db, "sig"),
    subjectType: input.subjectType,
    subjectId: input.subjectId,
    signerType: input.signerType,
    signerName: input.signerName,
    image: registerFile(db, {
      name: `signature-${input.signerType.toLowerCase()}.png`,
      contentType: "image/png",
      sizeBytes: 4200,
      url: input.imageDataUrl,
    }),
    signedAt: input.at,
    ip: input.ip,
  };
  db.signatures.push(signature);
  return signature;
}

/** After a signature, an inspection or settlement with both signatures moves forward. */
export function bothSigned(db: Db, subjectType: SignatureSubject, subjectId: Id): boolean {
  const kinds = new Set(
    db.signatures
      .filter((s) => s.subjectType === subjectType && s.subjectId === subjectId)
      .map((s) => s.signerType),
  );
  return kinds.has("TENANT") && kinds.has("MANAGER");
}

// ---------------------------------------------------------------------------
// Deposit settlement (6.5)
// ---------------------------------------------------------------------------

/**
 * Calculates the settlement from live ledger data and the move-out inspection.
 * refund = deposit - outstanding_rent - late_penalties - maintenance_charges - damage_charges.
 * A DRAFT settlement is recalculated in place, later stages are locked.
 */
export function calculateSettlement(db: Db, leaseId: Id, at: IsoDateTime): DepositSettlement {
  const lease = mustFind(db.leases, leaseId, "Lease");
  if (lease.status !== "MOVE_OUT")
    throw conflict("Start the move-out first: the lease must be in MOVE_OUT status");
  const balance = leaseBalance(db, leaseId);
  const moveOut = [...db.inspections]
    .reverse()
    .find((i) => i.leaseId === leaseId && i.type === "MOVE_OUT");
  if (!moveOut || (moveOut.status !== "COMPLETED" && moveOut.status !== "SIGNED"))
    throw conflict("Complete the move-out inspection before calculating the settlement");
  const damagesCents = moveOut.totalDeductionCents;
  const figures = {
    depositCents: lease.depositCents,
    outstandingRentCents: balance.rentDueCents,
    penaltiesCents: balance.penaltiesDueCents,
    maintenanceCents: balance.maintenanceDueCents,
    damagesCents,
  };
  let settlement = db.settlements.find((s) => s.leaseId === leaseId);
  if (settlement && settlement.status !== "DRAFT" && settlement.status !== "PENDING_APPROVAL") {
    throw conflict("The settlement has been approved and can no longer be recalculated");
  }
  if (!settlement) {
    settlement = {
      id: nextId(db, "stl"),
      leaseId,
      unitNo: lease.unitNo,
      tenantName: lease.tenantName,
      ...figures,
      refundCents: 0,
      status: "DRAFT",
      moveOutInspectionId: moveOut.id,
      approvedById: null,
      approvedByName: null,
      approvedAt: null,
      completedAt: null,
      createdAt: at,
    };
    db.settlements.push(settlement);
  }
  Object.assign(settlement, figures, { moveOutInspectionId: moveOut.id });
  settlement.refundCents = settlementRefund(figures);
  return settlement;
}

export function approveSettlement(
  db: Db,
  settlement: DepositSettlement,
  user: { id: Id; name: string },
  at: IsoDateTime,
): DepositSettlement {
  if (settlement.status !== "PENDING_APPROVAL") {
    throw conflict("Both the tenant and the manager must sign before approval");
  }
  settlement.status = "APPROVED";
  settlement.approvedById = user.id;
  settlement.approvedByName = user.name;
  settlement.approvedAt = at;
  return settlement;
}

/**
 * Completes the settlement: applies the deposit to what is owed (as a DEPOSIT_ADJUSTMENT
 * payment, oldest first), posts damage charges, records the refund payout and closes the
 * lease, tenant and unit. A negative refund leaves the balance due on the ledger.
 */
export function completeSettlement(
  db: Db,
  settlement: DepositSettlement,
  user: { id: Id; name: string },
  at: IsoDateTime,
): DepositSettlement {
  if (settlement.status !== "APPROVED")
    throw conflict("Only an approved settlement can be completed");
  const lease = mustFind(db.leases, settlement.leaseId, "Lease");
  const date = dateOf(at);
  if (settlement.damagesCents > 0) {
    postLedger(db, {
      leaseId: lease.id,
      type: "ADJUSTMENT",
      debitCents: settlement.damagesCents,
      description: "Damage charges from move-out inspection",
      sourceRef: { type: "SETTLEMENT", id: settlement.id },
      date,
      time: at.slice(11, 19),
    });
  }
  const totalOwed =
    settlement.outstandingRentCents +
    settlement.penaltiesCents +
    settlement.maintenanceCents +
    settlement.damagesCents;
  const applied = Math.min(settlement.depositCents, totalOwed);
  if (applied > 0) {
    recordPayment(db, {
      leaseId: lease.id,
      amountCents: applied,
      method: "DEPOSIT_ADJUSTMENT",
      reference: `Settlement ${settlement.id}`,
      paidAt: at,
      mode: "AUTO",
      recordedBy: user,
      noReceipt: true,
    });
  }
  if (settlement.refundCents > 0) {
    postLedger(db, {
      leaseId: lease.id,
      type: "ADJUSTMENT",
      debitCents: settlement.refundCents,
      description: "Deposit refund paid to tenant",
      sourceRef: { type: "SETTLEMENT", id: settlement.id },
      date,
      time: at.slice(11, 19),
    });
  }
  settlement.status = "COMPLETED";
  settlement.completedAt = at;
  lease.status = "CLOSED";
  const unit = db.units.find((u) => u.id === lease.unitId);
  if (unit) unit.status = "VACANT";
  const tenant = db.tenants.find((t) => t.id === lease.tenantId);
  if (tenant) tenant.status = "FORMER";
  if (tenant) {
    notify(db, {
      event: "SETTLEMENT_STATEMENT",
      channel: "EMAIL",
      tenant,
      date,
      relatedRef: { type: "SETTLEMENT", id: settlement.id },
      vars: {
        tenantName: tenant.fullName,
        unitNo: lease.unitNo,
        refund: formatMoney(Math.abs(settlement.refundCents)),
        outcome: settlement.refundCents >= 0 ? "refund" : "balance due",
      },
    });
  }
  return settlement;
}

// ---------------------------------------------------------------------------
// Leases
// ---------------------------------------------------------------------------

/** Terminating a lease puts it in MOVE_OUT and its unit in MOVING_OUT until the settlement closes. */
export function startMoveOut(db: Db, lease: Lease, moveOutDate: IsoDate): Lease {
  if (lease.status !== "ACTIVE" && lease.status !== "EXPIRED")
    throw conflict("Only an active lease can move out");
  lease.status = "MOVE_OUT";
  lease.moveOutDate = moveOutDate;
  const unit = db.units.find((u) => u.id === lease.unitId);
  if (unit) unit.status = "MOVING_OUT";
  return lease;
}

export function renewLease(lease: Lease, endDate: IsoDate, monthlyRentCents?: Cents): Lease {
  if (lease.status !== "ACTIVE" && lease.status !== "EXPIRED")
    throw conflict("Only an active or expired lease can be renewed");
  if (endDate <= lease.endDate)
    throw invalid("The new end date must be after the current end date", {
      endDate: ["Choose a later date"],
    });
  lease.endDate = endDate;
  lease.status = "ACTIVE";
  if (monthlyRentCents !== undefined) lease.monthlyRentCents = monthlyRentCents;
  return lease;
}

export function recordAudit(
  db: Db,
  user: { id: Id; name: string } | null,
  action: Parameters<typeof addAudit>[1]["action"],
  entity: string,
  entityId: Id | null,
  at: IsoDateTime,
  after?: Record<string, unknown> | null,
  before?: Record<string, unknown> | null,
): void {
  addAudit(db, { user, action, entity, entityId, at, after, before });
}

export interface SignInput {
  signerType: SignerType;
  signerName: string;
  imageDataUrl: string;
  at: IsoDateTime;
  ip: string;
}

/** Signs a completed inspection. When both parties have signed it becomes SIGNED. */
export function signInspection(db: Db, inspection: Inspection, input: SignInput): Signature {
  if (inspection.status !== "COMPLETED") throw conflict("Complete the inspection before signing");
  const signature = addSignature(db, {
    subjectType: "INSPECTION",
    subjectId: inspection.id,
    ...input,
  });
  if (bothSigned(db, "INSPECTION", inspection.id)) inspection.status = "SIGNED";
  return signature;
}

/** Signs a draft settlement. When both parties have signed it moves to PENDING_APPROVAL. */
export function signSettlement(db: Db, settlement: DepositSettlement, input: SignInput): Signature {
  if (settlement.status !== "DRAFT" && settlement.status !== "PENDING_APPROVAL") {
    throw conflict("The settlement is no longer open for signatures");
  }
  const signature = addSignature(db, {
    subjectType: "SETTLEMENT",
    subjectId: settlement.id,
    ...input,
  });
  if (settlement.status === "DRAFT" && bothSigned(db, "SETTLEMENT", settlement.id)) {
    settlement.status = "PENDING_APPROVAL";
  }
  return signature;
}
