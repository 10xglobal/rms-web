/**
 * Pure business rules from the Technical Proposal, section 6. No state, no I/O, so they
 * can be unit tested and handed to the backend team as worked examples.
 * All money is integer cents and all rates are integer basis points (100 = 1%).
 */
import type { Bps, Cents, Id, InvoiceStatus, ItemCondition, IsoDate } from "@/lib/api/types";
import { diffDays } from "../util/dates";

/** Integer division rounding half up, for non negative values. */
export function roundDivide(numerator: number, denominator: number): number {
  return Math.floor((numerator * 2 + denominator) / (denominator * 2));
}

/** `cents` x `bps` / 10000, rounded half up. */
export function percentOf(cents: Cents, bps: Bps): Cents {
  return roundDivide(cents * bps, 10_000);
}

/** 6.3 Late payment penalty: daily_penalty = round(overdue_balance x 1%). */
export function dailyPenalty(overdueBalanceCents: Cents, rateBps: Bps = 100): Cents {
  return percentOf(overdueBalanceCents, rateBps);
}

export interface PenaltyDayInput {
  /** Whole days past the due date on the day being charged. */
  daysOverdue: number;
  /** Unpaid rent left on the invoice. Penalties are never part of the base. */
  rentBalanceCents: Cents;
  /** Original invoice amount, the base of the cap. */
  invoiceAmountCents: Cents;
  /** Penalties already charged on this invoice (waived ones included). */
  accruedCents: Cents;
  rateBps: Bps;
  graceDays: number;
  /** Cap as a whole percent of the invoice amount, null for no cap. */
  capPct: number | null;
}

/**
 * 6.3 Late penalty for one day: simple (never on penalties), on the unpaid rent only, starting the
 * day after the grace period (grace 5 means day 5 is free and day 6 is the first charge), and
 * stopping once the penalties on the invoice reach the cap. Returns 0 when nothing is charged.
 */
export function penaltyForDay(input: PenaltyDayInput): Cents {
  if (input.daysOverdue <= input.graceDays || input.rentBalanceCents <= 0) return 0;
  let amount = dailyPenalty(input.rentBalanceCents, input.rateBps);
  if (input.capPct !== null) {
    const cap = percentOf(input.invoiceAmountCents, input.capPct * 100);
    amount = Math.min(amount, cap - input.accruedCents);
  }
  return Math.max(0, amount);
}

/** 6.2 Annual rent increase: new_rent = round(current_rent x (1 + 10%)). */
export function revisedRent(currentRentCents: Cents, rateBps: Bps = 1000): Cents {
  return currentRentCents + percentOf(currentRentCents, rateBps);
}

export type ChargeKind = "PENALTY" | "RENT" | "MAINTENANCE";

/** Something a payment can be applied to. */
export interface Charge {
  kind: ChargeKind;
  targetType: "PENALTY" | "INVOICE";
  id: Id;
  /** Due date for invoices, accrual date for penalties. Used for oldest first ordering. */
  date: IsoDate;
  outstandingCents: Cents;
  label: string;
}

const KIND_ORDER: Record<ChargeKind, number> = { PENALTY: 0, RENT: 1, MAINTENANCE: 2 };

export interface AllocationResult {
  allocations: { charge: Charge; amountCents: Cents }[];
  /** Left over after every charge is cleared, kept as account credit. */
  unallocatedCents: Cents;
}

/** Payable charges in allocation order: kind, then date, then id for a stable result. */
export function orderedCharges(charges: readonly Charge[]): Charge[] {
  return [...charges]
    .filter((c) => c.outstandingCents > 0)
    .sort(
      (a, b) =>
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
        a.date.localeCompare(b.date) ||
        a.id.localeCompare(b.id),
    );
}

/**
 * 6.4 Payment allocation: oldest first, penalties then rent then maintenance.
 * Charges are ordered by kind, then by date, then by id for a stable result.
 */
export function allocateOldestFirst(
  charges: readonly Charge[],
  paymentCents: Cents,
): AllocationResult {
  const ordered = orderedCharges(charges);
  let remaining = paymentCents;
  const allocations: AllocationResult["allocations"] = [];
  for (const charge of ordered) {
    if (remaining <= 0) break;
    const amountCents = Math.min(remaining, charge.outstandingCents);
    allocations.push({ charge, amountCents });
    remaining -= amountCents;
  }
  return { allocations, unallocatedCents: remaining };
}

export interface SettlementInput {
  depositCents: Cents;
  outstandingRentCents: Cents;
  penaltiesCents: Cents;
  maintenanceCents: Cents;
  damagesCents: Cents;
}

/**
 * 6.5 Deposit settlement:
 * refund = deposit - outstanding_rent - late_penalties - maintenance_charges - damage_charges.
 * A negative result is a balance due from the tenant, not a refund.
 */
export function settlementRefund(input: SettlementInput): Cents {
  return (
    input.depositCents -
    input.outstandingRentCents -
    input.penaltiesCents -
    input.maintenanceCents -
    input.damagesCents
  );
}

/**
 * Damage charge for one inspected line: replacement cost for each missing unit, plus one
 * replacement cost when the remaining item is damaged. Staff may override the result.
 */
export function damageDeduction(input: {
  quantityExpected: number;
  quantityFound: number;
  condition: ItemCondition;
  replacementCostCents: Cents;
}): Cents {
  const found = input.condition === "MISSING" ? 0 : input.quantityFound;
  const missing = Math.max(0, input.quantityExpected - found);
  const damaged = input.condition === "DAMAGED" && found > 0 ? 1 : 0;
  return (missing + damaged) * input.replacementCostCents;
}

const CONDITION_RANK: Record<ItemCondition, number> = {
  NEW: 0,
  GOOD: 1,
  FAIR: 2,
  POOR: 3,
  DAMAGED: 4,
  MISSING: 5,
};

export function conditionRank(condition: ItemCondition): number {
  return CONDITION_RANK[condition];
}

/**
 * Derives an invoice status from its figures. VOID is sticky. A past due balance is OVERDUE
 * even when partly paid, so penalties and the overdue filter line up.
 */
export function deriveInvoiceStatus(input: {
  current: InvoiceStatus;
  amountCents: Cents;
  paidCents: Cents;
  dueDate: IsoDate;
  today: IsoDate;
  sent: boolean;
}): InvoiceStatus {
  if (input.current === "VOID") return "VOID";
  if (input.paidCents >= input.amountCents) return "PAID";
  if (diffDays(input.today, input.dueDate) > 0) return "OVERDUE";
  if (input.paidCents > 0) return "PARTLY_PAID";
  return input.sent ? "SENT" : "DRAFT";
}
