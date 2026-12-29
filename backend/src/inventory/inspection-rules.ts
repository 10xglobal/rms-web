import type { ItemCondition } from '@prisma/client';
import type { ComparisonChange } from '../contract/types';
import type { Cents } from '../common/money/money';

/** Condition rank for the move-out comparison (handover 4.9): higher is worse. */
export const CONDITION_RANK: Record<ItemCondition, number> = { NEW: 0, GOOD: 1, FAIR: 2, POOR: 3, DAMAGED: 4, MISSING: 5 };

/**
 * Move-out deduction (handover 4.9): every missing piece, plus one when the item is damaged, at
 * the replacement cost. Expected 3 rods, found 2, Rs. 6,000.00 each gives 600000.
 */
export function damageDeduction(line: { quantityExpected: number; quantityFound: number; condition: ItemCondition; replacementCostCents: Cents }): Cents {
  const found = line.condition === 'MISSING' ? 0 : line.quantityFound;
  const missing = Math.max(0, line.quantityExpected - found);
  const damaged = line.condition === 'DAMAGED' && found > 0 ? 1 : 0;
  return (missing + damaged) * line.replacementCostCents;
}

/** How a move-out line differs from the move-in, first matching rule wins. */
export function comparisonChange(moveIn: { quantity: number; condition: ItemCondition }, moveOut: { quantity: number; condition: ItemCondition }): ComparisonChange {
  if (moveOut.condition === 'MISSING' || moveOut.quantity < moveIn.quantity) return 'MISSING';
  if (moveOut.condition === 'DAMAGED') return 'DAMAGED';
  if (CONDITION_RANK[moveOut.condition] > CONDITION_RANK[moveIn.condition]) return 'WORSE';
  if (CONDITION_RANK[moveOut.condition] < CONDITION_RANK[moveIn.condition]) return 'BETTER';
  return 'UNCHANGED';
}

/**
 * Deposit settlement (handover 4.10): refund = deposit - rent due - penalties - maintenance - damages.
 * Negative is a balance due from the tenant.
 */
export function settlementRefund(input: { depositCents: Cents; outstandingRentCents: Cents; penaltiesCents: Cents; maintenanceCents: Cents; damagesCents: Cents }): Cents {
  return input.depositCents - input.outstandingRentCents - input.penaltiesCents - input.maintenanceCents - input.damagesCents;
}
