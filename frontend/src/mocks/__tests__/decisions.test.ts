import { describe, expect, it } from "vitest";
import type { Lease, Payment, Tenant, Unit } from "@/lib/api/types";
import { createEmptyDb, channelAllowed, renderTemplate, type Db } from "../domain/db";
import {
  accruePenalties,
  applyRentRevisions,
  calculateSettlement,
  DomainError,
  generateInvoices,
  recordPayment,
  rentOnDate,
  reversePayment,
  startMoveOut,
} from "../domain/engine";
import { penaltyForDay } from "../domain/rules";
import { addDays } from "../util/dates";

const rs = (n: number) => n * 100;
const USER = { id: "usr_1", name: "Accountant" };

/** A bare database with one active lease. Fixtures are partial on purpose, only the fields the engine reads. */
function setup(overrides: Partial<Lease> = {}): { db: Db; lease: Lease } {
  const db = createEmptyDb("2026-12-04");
  db.units.push({ id: "unit_1", unitNo: "A-101", status: "OCCUPIED" } as unknown as Unit);
  db.tenants.push({
    id: "ten_1",
    fullName: "Nimal Perera",
    email: "nimal@example.com",
    phone: "0771234567",
    whatsapp: null,
    status: "ACTIVE",
  } as unknown as Tenant);
  const lease = {
    id: "lse_1",
    unitId: "unit_1",
    unitNo: "A-101",
    tenantId: "ten_1",
    tenantName: "Nimal Perera",
    status: "ACTIVE",
    startDate: "2026-01-01",
    endDate: "2028-12-31",
    dueDay: 5,
    monthlyRentCents: rs(100_000),
    depositCents: rs(200_000),
    nextRevisionDate: "2027-01-01",
    rentIncreaseBps: null,
    moveOutDate: null,
    ...overrides,
  } as unknown as Lease;
  db.leases.push(lease);
  return { db, lease };
}

function pay(db: Db, amountCents: number, paidAt: string): Payment {
  const { payment } = recordPayment(db, {
    leaseId: "lse_1",
    amountCents,
    method: "CASH",
    reference: null,
    paidAt,
    mode: "AUTO",
    recordedBy: USER,
  });
  // The returned payment is a copy, tests need the stored row.
  return db.payments.find((p) => p.id === payment.id) as Payment;
}

describe("penalty defaults (grace 5, 1 percent a day, cap 30 percent)", () => {
  const base = {
    rentBalanceCents: rs(100_000),
    invoiceAmountCents: rs(100_000),
    accruedCents: 0,
    rateBps: 100,
    graceDays: 5,
    capPct: 30,
  };

  it("charges nothing on day 5", () => {
    expect(penaltyForDay({ ...base, daysOverdue: 5 })).toBe(0);
  });

  it("charges the first penalty on day 6", () => {
    expect(penaltyForDay({ ...base, daysOverdue: 6 })).toBe(rs(1_000));
  });

  it("stops at the cap and trims the last day", () => {
    expect(penaltyForDay({ ...base, daysOverdue: 40, accruedCents: rs(29_500) })).toBe(rs(500));
    expect(penaltyForDay({ ...base, daysOverdue: 41, accruedCents: rs(30_000) })).toBe(0);
  });

  it("uses the unpaid rent after a partial payment", () => {
    expect(penaltyForDay({ ...base, daysOverdue: 9, rentBalanceCents: rs(60_000) })).toBe(rs(600));
  });

  it("charges nothing once the rent is paid", () => {
    expect(penaltyForDay({ ...base, daysOverdue: 9, rentBalanceCents: 0 })).toBe(0);
  });

  it("is applied by the daily job: day 5 free, day 6 first, partial payment lowers the base, cap holds", () => {
    const { db } = setup();
    generateInvoices(db, "2026-11", "2026-10-25", "2026-10-25");
    const due = "2026-11-05";
    const run = (offset: number) => accruePenalties(db, addDays(due, offset));
    expect(run(5)).toHaveLength(0);
    const first = run(6);
    expect(first).toHaveLength(1);
    expect(first[0].amountCents).toBe(rs(1_000));
    expect(first[0].date).toBe(addDays(due, 6));
    run(7);
    // Penalties are cleared first (2,000), so 42,000 leaves 60,000 of rent unpaid.
    pay(db, rs(42_000), `${addDays(due, 7)}T10:00:00+05:30`);
    const afterPart = run(8);
    expect(afterPart[0].amountCents).toBe(rs(600));
    expect(afterPart[0].overdueBaseCents).toBe(rs(60_000));
    for (let d = 9; d <= 80; d++) run(d);
    const total = db.penalties.reduce((sum, p) => sum + p.amountCents, 0);
    expect(total).toBe(rs(30_000));
    expect(total).toBeLessThanOrEqual(rs(30_000));
  });

  it("never charges penalty on penalty, even when penalties are unpaid", () => {
    const { db } = setup();
    generateInvoices(db, "2026-11", "2026-10-25", "2026-10-25");
    for (let d = 6; d <= 9; d++) accruePenalties(db, addDays("2026-11-05", d));
    expect(db.penalties.map((p) => p.amountCents)).toEqual(Array(4).fill(rs(1_000)));
  });
});

describe("rent revision boundary", () => {
  it("applies the new rent to the first invoice due on or after the anniversary", () => {
    const { db, lease } = setup({ nextRevisionDate: "2026-12-05" });
    expect(rentOnDate(db, lease, "2026-12-04")).toBe(rs(100_000));
    expect(rentOnDate(db, lease, "2026-12-05")).toBe(rs(110_000));
    expect(rentOnDate(db, lease, "2027-01-05")).toBe(rs(110_000));
  });

  it("does not bill the old rent for one more cycle", () => {
    // Anniversary is 3 Dec, billing day is 25 Nov, the December invoice is due 5 Dec.
    const { db } = setup({ nextRevisionDate: "2026-12-03" });
    const { created } = generateInvoices(db, "2026-12", "2026-11-25", "2026-11-25");
    expect(created[0].amountCents).toBe(rs(110_000));
  });

  it("keeps the old rent for an invoice due the day before the anniversary", () => {
    const { db } = setup({ nextRevisionDate: "2026-12-06" });
    const { created } = generateInvoices(db, "2026-12", "2026-11-25", "2026-11-25");
    expect(created[0].amountCents).toBe(rs(100_000));
  });

  it("does not raise the rent twice when the daily job runs later", () => {
    const { db, lease } = setup({ nextRevisionDate: "2026-12-03" });
    const first = generateInvoices(db, "2026-12", "2026-11-25", "2026-11-25").created[0];
    applyRentRevisions(db, "2026-12-03");
    expect(lease.monthlyRentCents).toBe(rs(110_000));
    expect(first.amountCents).toBe(rs(110_000));
    const next = generateInvoices(db, "2027-01", "2026-12-25", "2026-12-25").created[0];
    expect(next.amountCents).toBe(rs(110_000));
  });
});

describe("overpayment credit and payment reversal", () => {
  it("applies credit automatically to the next invoice, oldest payment first", () => {
    const { db } = setup();
    const payment = pay(db, rs(30_000), "2026-11-20T10:00:00+05:30");
    expect(payment.unallocatedCents).toBe(rs(30_000));
    const { created } = generateInvoices(db, "2026-12", "2026-11-25", "2026-11-25");
    const invoice = created[0];
    expect(invoice.paidCents).toBe(rs(30_000));
    expect(invoice.balanceCents).toBe(rs(70_000));
    expect(db.payments[0].unallocatedCents).toBe(0);
    const alloc = db.allocations.find((a) => a.invoiceId === invoice.id);
    expect(alloc?.creditApplied).toBe(true);
    const row = db.ledger.find((e) => e.type === "CREDIT_APPLIED");
    expect(row?.debitCents).toBe(0);
    expect(row?.creditCents).toBe(0);
  });

  it("clears the invoice when the credit covers it", () => {
    const { db } = setup();
    pay(db, rs(150_000), "2026-11-20T10:00:00+05:30");
    const invoice = generateInvoices(db, "2026-12", "2026-11-25", "2026-11-25").created[0];
    expect(invoice.status).toBe("PAID");
    expect(db.payments[0].unallocatedCents).toBe(rs(50_000));
  });

  it("reverses a payment, restores balances and voids the receipt", () => {
    const { db } = setup();
    generateInvoices(db, "2026-11", "2026-10-25", "2026-10-25");
    const payment = pay(db, rs(100_000), "2026-11-03T10:00:00+05:30");
    const invoice = db.invoices[0];
    expect(invoice.status).toBe("PAID");
    const ledgerBefore = db.ledger[db.ledger.length - 1].balanceAfterCents;
    reversePayment(db, payment, "Cheque bounced", USER, "2026-11-10T09:00:00+05:30");
    expect(payment.status).toBe("REVERSED");
    expect(payment.reverseReason).toBe("Cheque bounced");
    expect(invoice.paidCents).toBe(0);
    expect(invoice.balanceCents).toBe(rs(100_000));
    expect(db.receipts[0].status).toBe("REVERSED");
    const last = db.ledger[db.ledger.length - 1];
    expect(last.type).toBe("REVERSAL");
    expect(last.debitCents).toBe(rs(100_000));
    expect(last.balanceAfterCents).toBe(ledgerBefore + rs(100_000));
  });

  it("also takes back credit the payment had applied to a later invoice", () => {
    const { db } = setup();
    const payment = pay(db, rs(30_000), "2026-11-20T10:00:00+05:30");
    const invoice = generateInvoices(db, "2026-12", "2026-11-25", "2026-11-25").created[0];
    reversePayment(db, payment, "Wrong tenant", USER, "2026-11-26T09:00:00+05:30");
    expect(invoice.paidCents).toBe(0);
    expect(invoice.balanceCents).toBe(rs(100_000));
  });

  it("does not use a reversed payment as credit", () => {
    const { db } = setup();
    const payment = pay(db, rs(30_000), "2026-11-20T10:00:00+05:30");
    reversePayment(db, payment, "Keying error", USER, "2026-11-21T09:00:00+05:30");
    const invoice = generateInvoices(db, "2026-12", "2026-11-25", "2026-11-25").created[0];
    expect(invoice.paidCents).toBe(0);
  });

  it("rejects a second reversal and deposit adjustments", () => {
    const { db } = setup();
    const payment = pay(db, rs(1_000), "2026-11-20T10:00:00+05:30");
    reversePayment(db, payment, "Keying error", USER, "2026-11-21T09:00:00+05:30");
    expect(() =>
      reversePayment(db, payment, "Again please", USER, "2026-11-22T09:00:00+05:30"),
    ).toThrow(DomainError);
    const adjustment = { ...payment, id: "pay_x", status: "POSTED", method: "DEPOSIT_ADJUSTMENT" };
    expect(() =>
      reversePayment(db, adjustment as Payment, "Not allowed", USER, "2026-11-22T09:00:00+05:30"),
    ).toThrow(/settlement/);
  });
});

describe("reversal reason types and penalty backfill", () => {
  /** Rent due 5 Nov, penalties accrue days 6 to 14, paid in full on 20 Nov (day 15). */
  function paidLate() {
    const { db } = setup();
    generateInvoices(db, "2026-11", "2026-10-25", "2026-10-25");
    for (let d = 6; d <= 14; d++) accruePenalties(db, addDays("2026-11-05", d));
    const payment = pay(db, rs(109_000), "2026-11-20T10:00:00+05:30");
    for (let d = 15; d <= 19; d++) accruePenalties(db, addDays("2026-11-05", d));
    expect(db.penalties).toHaveLength(9);
    return { db, payment };
  }

  it("backfills penalties for the days the invoice looked paid when the cheque bounced", () => {
    const { db, payment } = paidLate();
    reversePayment(
      db,
      payment,
      "Bank notice received",
      USER,
      "2026-11-25T09:00:00+05:30",
      "CHEQUE_BOUNCED",
    );
    const added = db.penalties.slice(9);
    expect(added.map((p) => p.date)).toEqual([
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
      "2026-11-23",
      "2026-11-24",
    ]);
    expect(added.every((p) => p.amountCents === rs(1_000))).toBe(true);
    expect(payment.reverseReasonType).toBe("CHEQUE_BOUNCED");
  });

  it("does not backfill for a mistake or other reasons", () => {
    for (const type of ["MISTAKE", "OTHER"] as const) {
      const { db, payment } = paidLate();
      reversePayment(db, payment, "Keying error", USER, "2026-11-25T09:00:00+05:30", type);
      expect(db.penalties).toHaveLength(9);
    }
  });

  it("backfill respects the grace days and the cap", () => {
    const { db, payment } = paidLate();
    // Reversed long after: only 30 percent of the invoice (Rs. 30,000) can ever accrue.
    reversePayment(
      db,
      payment,
      "Bank notice received",
      USER,
      "2027-03-01T09:00:00+05:30",
      "CHEQUE_BOUNCED",
    );
    const total = db.penalties.reduce((sum, p) => sum + p.amountCents, 0);
    expect(total).toBe(rs(30_000));
  });

  it("does not backfill days inside the grace period", () => {
    const { db } = setup();
    generateInvoices(db, "2026-11", "2026-10-25", "2026-10-25");
    const payment = pay(db, rs(100_000), "2026-11-02T10:00:00+05:30");
    reversePayment(
      db,
      payment,
      "Bank notice received",
      USER,
      "2026-11-09T09:00:00+05:30",
      "CHEQUE_BOUNCED",
    );
    // Days 2 to 8 of the period: day 5 is the due date, grace runs to 10 Nov, nothing is charged.
    expect(db.penalties).toHaveLength(0);
  });
});

describe("move out", () => {
  it("terminating sets the unit to MOVING_OUT", () => {
    const { db, lease } = setup();
    startMoveOut(db, lease, "2026-12-31");
    expect(db.units[0].status).toBe("MOVING_OUT");
    expect(lease.status).toBe("MOVE_OUT");
  });

  it("refuses to calculate a settlement before the move-out inspection is complete", () => {
    const { db, lease } = setup();
    startMoveOut(db, lease, "2026-12-31");
    const attempt = () => calculateSettlement(db, lease.id, "2026-12-31T10:00:00+05:30");
    expect(attempt).toThrow(/inspection/);
    db.inspections.push({
      id: "ins_1",
      leaseId: lease.id,
      type: "MOVE_OUT",
      status: "IN_PROGRESS",
      totalDeductionCents: 0,
    } as unknown as (typeof db.inspections)[number]);
    expect(attempt).toThrow(/inspection/);
    db.inspections[0].status = "COMPLETED";
    expect(attempt().status).toBe("DRAFT");
  });
});

describe("messages", () => {
  it("shows ISO dates as 02 Dec 2026", () => {
    expect(
      renderTemplate("Due {{due_date}} for {{period}}", {
        dueDate: "2026-12-02",
        period: "2026-12",
      }),
    ).toBe("Due 02 Dec 2026 for 2026-12");
  });

  it("respects tenant channel preferences, in app always allowed", () => {
    const { db } = setup();
    db.notificationPrefs["ten_1"] = { email: false, sms: true, whatsapp: false };
    expect(channelAllowed(db, "ten_1", "EMAIL")).toBe(false);
    expect(channelAllowed(db, "ten_1", "SMS")).toBe(true);
    expect(channelAllowed(db, "ten_1", "WHATSAPP")).toBe(false);
    expect(channelAllowed(db, "ten_1", "IN_APP")).toBe(true);
    expect(channelAllowed(db, "ten_2", "EMAIL")).toBe(true);
  });

  it("always sends critical notices by email, other channels still follow preferences", () => {
    const { db } = setup();
    db.notificationPrefs["ten_1"] = { email: false, sms: false, whatsapp: false };
    for (const event of [
      "OVERDUE_NOTICE",
      "RENT_REVISION_NOTICE",
      "SETTLEMENT_STATEMENT",
    ] as const) {
      expect(channelAllowed(db, "ten_1", "EMAIL", event)).toBe(true);
      expect(channelAllowed(db, "ten_1", "SMS", event)).toBe(false);
      expect(channelAllowed(db, "ten_1", "WHATSAPP", event)).toBe(false);
    }
    expect(channelAllowed(db, "ten_1", "EMAIL", "PAYMENT_REMINDER")).toBe(false);
    expect(channelAllowed(db, "ten_1", "EMAIL", "RECEIPT_ISSUED")).toBe(false);
  });
});
