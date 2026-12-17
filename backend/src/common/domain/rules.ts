/**
 * Pure business rules (proposal section 6, handover section 4). No state and no I/O, so every
 * worked example can be unit tested. Ported from frontend/src/mocks/domain/rules.ts, which is the
 * reference implementation. All money is integer cents, all rates integer basis points.
 */
import type { InvoiceStatus, ItemCondition } from '@prisma/client';
import type { Bps, Cents } from '../money/money';
import { diffDays, type IsoDate } from '../time/dates';

/** Integer division rounding half up, for non negative values. */
export function roundDivide(numerator: number, denominator: number): number {
  return Math.floor((numerator * 2 + denominator) / (denominator * 2));
}

/** `cents` x `bps` / 10000, rounded half up. */
export function percentOf(cents: Cents, bps: Bps): Cents {
  return roundDivide(cents * bps, 10_000);
}

/** Late penalty for one day: round(overdue balance x rate). */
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
  /** Penalties already charged on this invoice, waived ones included. */
  accruedCents: Cents;
  rateBps: Bps;
  graceDays: number;
  /** Cap as a whole percent of the invoice amount, null for no cap. */
  capPct: number | null;
}

/**
 * Late penalty for one day (D2): simple, on the unpaid rent only, starting the day after the
 * grace period (grace 5: day 5 is free, day 6 is the first charge), stopping at the cap.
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

/** Annual rent increase: new = old + round(old x rate). */
export function revisedRent(currentRentCents: Cents, rateBps: Bps = 1000): Cents {
  return currentRentCents + percentOf(currentRentCents, rateBps);
}

/**
 * Rent in effect on a date (D1): starting from the stored rent, apply every anniversary that falls
 * on or before `onDate` and on or before the lease end, without persisting anything.
 */
export function rentOnDate(input: {
  monthlyRentCents: Cents;
  nextRevisionDate: IsoDate;
  endDate: IsoDate;
  rateBps: Bps;
  onDate: IsoDate;
}): Cents {
  let rent = input.monthlyRentCents;
  let next = input.nextRevisionDate;
  let guard = 0;
  while (next <= input.onDate && next <= input.endDate && guard < 100) {
    rent = revisedRent(rent, input.rateBps);
    next = addYear(next);
    guard += 1;
  }
  return rent;
}

function addYear(date: IsoDate): IsoDate {
  const [y, m, d] = date.split('-').map(Number);
  const year = y + 1;
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return `${year}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/**
 * Line total for a maintenance cost line: quantity (at most 2 decimals) x unit cost, in integer
 * math, rounded half up.
 */
export function lineTotalCents(quantity: number, unitCostCents: Cents): Cents {
  const hundredths = Math.round(quantity * 100);
  return roundDivide(hundredths * unitCostCents, 100);
}

export type ChargeKind = 'PENALTY' | 'RENT' | 'MAINTENANCE';

/** Something a payment can be applied to. */
export interface Charge {
  kind: ChargeKind;
  targetType: 'PENALTY' | 'INVOICE';
  id: string;
  /** Due date for invoices, accrual date for penalties. */
  date: IsoDate;
  outstandingCents: Cents;
  label: string;
}

const KIND_ORDER: Record<ChargeKind, number> = { PENALTY: 0, RENT: 1, MAINTENANCE: 2 };

export interface AllocationResult<C extends Charge = Charge> {
  allocations: { charge: C; amountCents: Cents }[];
  /** Left over after every charge is cleared, kept as account credit. */
  unallocatedCents: Cents;
}

/** Payable charges in AUTO allocation order: kind, then date, then id. */
export function orderedCharges<C extends Charge>(charges: readonly C[]): C[] {
  return charges
    .filter((c) => c.outstandingCents > 0)
    .sort(
      (a, b) =>
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
        a.date.localeCompare(b.date) ||
        a.id.localeCompare(b.id),
    );
}

/** AUTO allocation: oldest first, penalties then rent then maintenance. */
export function allocateOldestFirst<C extends Charge>(
  charges: readonly C[],
  paymentCents: Cents,
): AllocationResult<C> {
  let remaining = paymentCents;
  const allocations: AllocationResult<C>['allocations'] = [];
  for (const charge of orderedCharges(charges)) {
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

/** refund = deposit - rent - penalties - maintenance - damages. Negative is a balance due. */
export function settlementRefund(input: SettlementInput): Cents {
  return (
    input.depositCents -
    input.outstandingRentCents -
    input.penaltiesCents -
    input.maintenanceCents -
    input.damagesCents
  );
}

/** Move-out deduction: replacement cost per missing unit, plus one when the item is damaged. */
export function damageDeduction(input: {
  quantityExpected: number;
  quantityFound: number;
  condition: ItemCondition;
  replacementCostCents: Cents;
}): Cents {
  const found = input.condition === 'MISSING' ? 0 : input.quantityFound;
  const missing = Math.max(0, input.quantityExpected - found);
  const damaged = input.condition === 'DAMAGED' && found > 0 ? 1 : 0;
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
 * Invoice status from its figures. VOID is sticky. A past due balance is OVERDUE even when partly
 * paid. An invoice due today is not overdue until tomorrow.
 */
export function deriveInvoiceStatus(input: {
  current: InvoiceStatus;
  amountCents: Cents;
  paidCents: Cents;
  dueDate: IsoDate;
  today: IsoDate;
  sent: boolean;
}): InvoiceStatus {
  if (input.current === 'VOID') return 'VOID';
  if (input.paidCents >= input.amountCents) return 'PAID';
  if (diffDays(input.today, input.dueDate) > 0) return 'OVERDUE';
  if (input.paidCents > 0) return 'PARTLY_PAID';
  return input.sent ? 'SENT' : 'DRAFT';
}
