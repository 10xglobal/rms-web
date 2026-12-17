import { Prisma } from '@prisma/client';

/**
 * Money is integer cents in the API and NUMERIC(12,2) in PostgreSQL. This file is the only place
 * that converts between them (handover section 2.1). Never use float math on money.
 */
export type Cents = number;
/** Integer basis points, 100 = 1%. */
export type Bps = number;

/** A NUMERIC(12,2) value to integer cents, rounding half up. */
export function toCents(value: Prisma.Decimal | null | undefined): Cents {
  if (value === null || value === undefined) return 0;
  return value.mul(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toNumber();
}

/** Integer cents to a NUMERIC(12,2) value. Throws on a fraction of a cent. */
export function fromCents(cents: Cents): Prisma.Decimal {
  assertCents(cents);
  return new Prisma.Decimal(cents).div(100);
}

export function isCents(value: unknown): value is Cents {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function assertCents(value: number): void {
  if (!isCents(value)) throw new Error(`Money must be whole cents, got ${String(value)}`);
}

/** "Rs. 125,000.00", negative as "-Rs. 40,000.00" (matches the frontend formatter). */
export function formatLkr(cents: Cents): string {
  assertCents(cents);
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.trunc(abs / 100);
  const fraction = String(abs % 100).padStart(2, '0');
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}Rs. ${grouped}.${fraction}`;
}

export function sumCents(values: readonly Cents[]): Cents {
  return values.reduce((total, value) => total + value, 0);
}
