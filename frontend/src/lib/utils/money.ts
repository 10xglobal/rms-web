/**
 * Money helpers. All amounts are integer cents (LKR). Never use float math on
 * money: convert user input with `parseMoneyToCents` and do arithmetic on cents.
 */

import type { Cents } from "@/lib/api/types";

export type { Cents };

const CURRENCY_PREFIX = "Rs.";

function assertCents(cents: number): void {
  if (!Number.isInteger(cents)) {
    throw new Error(`Money must be integer cents, received ${cents}`);
  }
}

/** Formats integer cents as "Rs. 125,000.00". */
export function formatMoney(cents: Cents): string {
  assertCents(cents);
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.trunc(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${CURRENCY_PREFIX} ${grouped}.${fraction}`;
}

/**
 * Parses a decimal string such as "125,000.50" into integer cents using string
 * handling only, so no floating point rounding can occur. Returns null when invalid.
 */
export function parseMoneyToCents(input: string): Cents | null {
  const cleaned = input.replace(/[\s,]|Rs\.?/gi, "");
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return sign === "-" ? -cents : cents;
}

export function sumCents(values: readonly Cents[]): Cents {
  return values.reduce((total, value) => {
    assertCents(value);
    return total + value;
  }, 0);
}

/** Integer cents as a plain decimal string for inputs, for example 12500050 becomes "125000.50". */
export function formatCentsPlain(cents: Cents): string {
  assertCents(cents);
  const negative = cents < 0;
  const abs = Math.abs(cents);
  return `${negative ? "-" : ""}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
