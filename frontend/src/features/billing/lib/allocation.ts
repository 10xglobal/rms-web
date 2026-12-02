import type { Cents, ManualAllocation, OutstandingCharge } from "@/lib/api/types";
import { formatMoney, parseMoneyToCents } from "@/lib/utils/money";

/**
 * Allocation preview for Record Payment. It mirrors what the server does so the screen can show
 * the outcome before the payment is confirmed. Charges must arrive in the order the server
 * returns them (penalties, rent, maintenance, then oldest first), so the order is never
 * recomputed here. All money is integer cents.
 */

export function chargeKey(charge: OutstandingCharge): string {
  return charge.targetType === "INVOICE"
    ? `INVOICE:${charge.invoiceId}`
    : `PENALTY:${charge.penaltyId}`;
}

export interface AllocationLine {
  charge: OutstandingCharge;
  amountCents: Cents;
}

export interface AllocationPreview {
  lines: AllocationLine[];
  allocatedCents: Cents;
  /** Left over after allocation, kept as account credit. */
  unallocatedCents: Cents;
}

export function totalOutstanding(charges: readonly OutstandingCharge[]): Cents {
  return charges.reduce((sum, c) => sum + c.outstandingCents, 0);
}

/** Oldest first allocation: walks the charges in order and pays each in full until money runs out. */
export function autoAllocate(
  charges: readonly OutstandingCharge[],
  paymentCents: Cents,
): AllocationPreview {
  const payment = Math.max(0, paymentCents);
  let remaining = payment;
  const lines: AllocationLine[] = [];
  for (const charge of charges) {
    if (remaining <= 0) break;
    if (charge.outstandingCents <= 0) continue;
    const amountCents = Math.min(remaining, charge.outstandingCents);
    lines.push({ charge, amountCents });
    remaining -= amountCents;
  }
  return { lines, allocatedCents: payment - remaining, unallocatedCents: remaining };
}

export interface ManualEvaluation extends AllocationPreview {
  /** Error text per charge key, for rows with an invalid amount. */
  errors: Record<string, string>;
  /** Problem with the allocation as a whole, for example more allocated than paid. */
  formError: string | null;
  valid: boolean;
}

/**
 * Checks manual amounts typed per charge (a map of charge key to input text, blank means none).
 * Each amount must be above zero and not more than the charge owes, and the total must not
 * exceed the payment. At least one line is required. Any difference stays as account credit.
 */
export function evaluateManual(
  charges: readonly OutstandingCharge[],
  inputs: Readonly<Record<string, string>>,
  paymentCents: Cents,
): ManualEvaluation {
  const errors: Record<string, string> = {};
  const lines: AllocationLine[] = [];
  for (const charge of charges) {
    const key = chargeKey(charge);
    const text = (inputs[key] ?? "").trim();
    if (text === "") continue;
    const amountCents = parseMoneyToCents(text);
    if (amountCents === null || amountCents < 0) {
      errors[key] = "Enter a valid amount";
    } else if (amountCents === 0) {
      continue;
    } else if (amountCents > charge.outstandingCents) {
      errors[key] = `More than owed (${formatMoney(charge.outstandingCents)})`;
    } else {
      lines.push({ charge, amountCents });
    }
  }
  const allocatedCents = lines.reduce((sum, l) => sum + l.amountCents, 0);
  const hasErrors = Object.keys(errors).length > 0;
  let formError: string | null = null;
  if (allocatedCents > paymentCents) {
    formError = `Allocated ${formatMoney(allocatedCents - paymentCents)} more than the payment`;
  } else if (lines.length === 0 && !hasErrors) {
    formError = "Allocate the payment to at least one item";
  }
  return {
    lines,
    allocatedCents,
    unallocatedCents: paymentCents - allocatedCents,
    errors,
    formError,
    valid: !hasErrors && formError === null,
  };
}

/** Pre-fills manual inputs from an automatic preview, so the user adjusts instead of starting blank. */
export function inputsFromPreview(preview: AllocationPreview): Record<string, string> {
  const inputs: Record<string, string> = {};
  for (const line of preview.lines) {
    const whole = Math.trunc(line.amountCents / 100);
    const fraction = String(line.amountCents % 100).padStart(2, "0");
    inputs[chargeKey(line.charge)] = `${whole}.${fraction}`;
  }
  return inputs;
}

export function toManualAllocations(lines: readonly AllocationLine[]): ManualAllocation[] {
  return lines.map(({ charge, amountCents }) =>
    charge.targetType === "INVOICE"
      ? { targetType: "INVOICE", invoiceId: charge.invoiceId ?? undefined, amountCents }
      : { targetType: "PENALTY", penaltyId: charge.penaltyId ?? undefined, amountCents },
  );
}
