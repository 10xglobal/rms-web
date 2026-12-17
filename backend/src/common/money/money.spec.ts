import { Prisma } from '@prisma/client';
import { formatLkr, fromCents, isCents, toCents } from './money';

describe('money conversion', () => {
  it('converts NUMERIC to integer cents and back', () => {
    expect(toCents(new Prisma.Decimal('125000.00'))).toBe(12_500_000);
    expect(toCents(new Prisma.Decimal('0.01'))).toBe(1);
    expect(fromCents(12_500_000).toFixed(2)).toBe('125000.00');
    expect(toCents(fromCents(-4_000_000))).toBe(-4_000_000);
  });

  it('rejects fractions of a cent', () => {
    expect(isCents(1.5)).toBe(false);
    expect(() => fromCents(0.5)).toThrow();
  });

  it('formats LKR like the frontend', () => {
    expect(formatLkr(12_500_000)).toBe('Rs. 125,000.00');
    expect(formatLkr(5)).toBe('Rs. 0.05');
    expect(formatLkr(-4_000_000)).toBe('-Rs. 40,000.00');
  });
});
