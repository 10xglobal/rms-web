import { comparisonChange, damageDeduction, settlementRefund } from './inspection-rules';

describe('inspection rules (handover 4.9 and 4.10)', () => {
  it('charges each missing piece at the replacement cost', () => {
    expect(damageDeduction({ quantityExpected: 3, quantityFound: 2, condition: 'GOOD', replacementCostCents: 600_000 })).toBe(600_000);
  });

  it('charges one replacement for a damaged item that is still there', () => {
    expect(damageDeduction({ quantityExpected: 1, quantityFound: 1, condition: 'DAMAGED', replacementCostCents: 7_000_000 })).toBe(7_000_000);
  });

  it('treats a MISSING condition as nothing found', () => {
    expect(damageDeduction({ quantityExpected: 1, quantityFound: 1, condition: 'MISSING', replacementCostCents: 12_000_000 })).toBe(12_000_000);
  });

  it('charges nothing when everything is there in fair shape', () => {
    expect(damageDeduction({ quantityExpected: 2, quantityFound: 2, condition: 'FAIR', replacementCostCents: 500_000 })).toBe(0);
    expect(damageDeduction({ quantityExpected: 2, quantityFound: 3, condition: 'GOOD', replacementCostCents: 500_000 })).toBe(0);
  });

  it('derives the comparison change in rule order', () => {
    expect(comparisonChange({ quantity: 2, condition: 'GOOD' }, { quantity: 1, condition: 'GOOD' })).toBe('MISSING');
    expect(comparisonChange({ quantity: 1, condition: 'GOOD' }, { quantity: 1, condition: 'MISSING' })).toBe('MISSING');
    expect(comparisonChange({ quantity: 1, condition: 'GOOD' }, { quantity: 1, condition: 'DAMAGED' })).toBe('DAMAGED');
    expect(comparisonChange({ quantity: 1, condition: 'GOOD' }, { quantity: 1, condition: 'POOR' })).toBe('WORSE');
    expect(comparisonChange({ quantity: 1, condition: 'FAIR' }, { quantity: 1, condition: 'NEW' })).toBe('BETTER');
    expect(comparisonChange({ quantity: 1, condition: 'GOOD' }, { quantity: 1, condition: 'GOOD' })).toBe('UNCHANGED');
  });

  it('computes the worked settlement examples', () => {
    expect(settlementRefund({ depositCents: 20_000_000, outstandingRentCents: 5_000_000, penaltiesCents: 1_000_000, maintenanceCents: 500_000, damagesCents: 1_200_000 })).toBe(12_300_000);
    expect(settlementRefund({ depositCents: 10_000_000, outstandingRentCents: 12_000_000, penaltiesCents: 2_000_000, maintenanceCents: 0, damagesCents: 0 })).toBe(-4_000_000);
  });
});
