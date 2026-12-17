import {
  allocateOldestFirst,
  type Charge,
  damageDeduction,
  dailyPenalty,
  deriveInvoiceStatus,
  lineTotalCents,
  penaltyForDay,
  percentOf,
  rentOnDate,
  revisedRent,
  roundDivide,
  settlementRefund,
} from './rules';

const rs = (n: number) => Math.round(n * 100);

describe('roundDivide and percentOf', () => {
  it('rounds half up', () => {
    expect(roundDivide(5, 10)).toBe(1);
    expect(roundDivide(4, 10)).toBe(0);
    expect(roundDivide(15, 10)).toBe(2);
    expect(percentOf(rs(100_000), 100)).toBe(rs(1_000));
  });
});

describe('annual rent increase', () => {
  it('adds 10 percent on the anniversary', () => {
    expect(revisedRent(rs(100_000))).toBe(rs(110_000));
    expect(revisedRent(rs(85_500))).toBe(rs(94_050));
  });

  it('rounds half up to whole cents', () => {
    expect(revisedRent(1)).toBe(1);
    expect(revisedRent(5)).toBe(6);
  });

  it('honours a per lease rate', () => {
    expect(revisedRent(rs(100_000), 500)).toBe(rs(105_000));
    expect(revisedRent(10_000_000, 800)).toBe(10_800_000);
  });
});

describe('rent in effect on a due date (D1)', () => {
  const lease = {
    monthlyRentCents: 8_550_000,
    nextRevisionDate: '2026-12-05',
    endDate: '2027-12-31',
    rateBps: 1000,
  };

  it('uses the new rent when the anniversary is on or before the due date', () => {
    expect(rentOnDate({ ...lease, onDate: '2026-12-05' })).toBe(9_405_000);
  });

  it('keeps the old rent when the anniversary is the day after the due date', () => {
    expect(rentOnDate({ ...lease, onDate: '2026-12-04' })).toBe(8_550_000);
  });

  it('never revises past the lease end', () => {
    expect(rentOnDate({ ...lease, endDate: '2026-12-04', onDate: '2026-12-05' })).toBe(8_550_000);
  });

  it('catches up several missed anniversaries', () => {
    expect(rentOnDate({ ...lease, endDate: '2030-01-01', onDate: '2028-12-05' })).toBe(
      revisedRent(revisedRent(revisedRent(8_550_000))),
    );
  });
});

describe('late penalty', () => {
  it('charges 1 percent of the overdue balance per day', () => {
    expect(dailyPenalty(rs(100_000))).toBe(rs(1_000));
    expect(dailyPenalty(rs(45_250))).toBe(rs(452.5));
  });

  it('is simple, so the same balance gives the same daily charge', () => {
    const tenDays = Array.from({ length: 10 }, () => dailyPenalty(rs(100_000))).reduce(
      (a, b) => a + b,
      0,
    );
    expect(tenDays).toBe(rs(10_000));
  });

  it('is zero when nothing is overdue', () => {
    expect(dailyPenalty(0)).toBe(0);
  });

  // Handover 4.3 worked example: Rs. 100,000 due 2026-12-05, grace 5, 1%, cap 30%.
  const base = {
    rentBalanceCents: rs(100_000),
    invoiceAmountCents: rs(100_000),
    accruedCents: 0,
    rateBps: 100,
    graceDays: 5,
    capPct: 30,
  };

  it('keeps day 5 free and charges from day 6', () => {
    expect(penaltyForDay({ ...base, daysOverdue: 5 })).toBe(0);
    expect(penaltyForDay({ ...base, daysOverdue: 6 })).toBe(rs(1_000));
  });

  it('accrues Rs. 5,000 by day 10 and stops at the 30 percent cap on day 35', () => {
    let accrued = 0;
    const byDay: Record<number, number> = {};
    for (let day = 1; day <= 40; day += 1) {
      accrued += penaltyForDay({ ...base, daysOverdue: day, accruedCents: accrued });
      byDay[day] = accrued;
    }
    expect(byDay[10]).toBe(rs(5_000));
    expect(byDay[34]).toBe(rs(29_000));
    expect(byDay[35]).toBe(rs(30_000));
    expect(byDay[40]).toBe(rs(30_000));
  });

  it('charges on the reduced rent balance after a part payment', () => {
    expect(penaltyForDay({ ...base, daysOverdue: 8, rentBalanceCents: rs(60_000) })).toBe(
      rs(600),
    );
  });

  it('has no cap when capPct is null', () => {
    expect(
      penaltyForDay({ ...base, capPct: null, accruedCents: rs(90_000), daysOverdue: 99 }),
    ).toBe(rs(1_000));
  });
});

describe('maintenance line totals', () => {
  it('multiplies in integer math with half up rounding', () => {
    expect(lineTotalCents(2, 450_000)).toBe(900_000);
    expect(lineTotalCents(1.5, 333)).toBe(500);
    expect(lineTotalCents(0.25, 2)).toBe(1);
  });
});

describe('payment allocation', () => {
  const charges: Charge[] = [
    { kind: 'RENT', targetType: 'INVOICE', id: 'inv_2', date: '2026-11-05', outstandingCents: rs(100_000), label: 'Rent 2026-11' },
    { kind: 'RENT', targetType: 'INVOICE', id: 'inv_1', date: '2026-10-05', outstandingCents: rs(100_000), label: 'Rent 2026-10' },
    { kind: 'MAINTENANCE', targetType: 'INVOICE', id: 'inv_m', date: '2026-09-01', outstandingCents: rs(8_000), label: 'Maintenance' },
    { kind: 'PENALTY', targetType: 'PENALTY', id: 'pen_1', date: '2026-11-20', outstandingCents: rs(3_000), label: 'Penalty' },
  ];

  it('clears penalties first, then rent oldest first, then maintenance', () => {
    const { allocations, unallocatedCents } = allocateOldestFirst(charges, rs(150_000));
    expect(allocations.map((a) => [a.charge.id, a.amountCents])).toEqual([
      ['pen_1', rs(3_000)],
      ['inv_1', rs(100_000)],
      ['inv_2', rs(47_000)],
    ]);
    expect(unallocatedCents).toBe(0);
  });

  it('keeps any overpayment as credit', () => {
    const { allocations, unallocatedCents } = allocateOldestFirst(charges, rs(300_000));
    expect(allocations).toHaveLength(4);
    expect(unallocatedCents).toBe(rs(300_000 - 211_000));
  });

  it('allocates nothing for a zero payment', () => {
    expect(allocateOldestFirst(charges, 0).allocations).toEqual([]);
  });
});

describe('deposit settlement', () => {
  it('refunds the deposit minus every deduction (example A)', () => {
    expect(
      settlementRefund({
        depositCents: rs(200_000),
        outstandingRentCents: rs(50_000),
        penaltiesCents: rs(10_000),
        maintenanceCents: rs(5_000),
        damagesCents: rs(12_000),
      }),
    ).toBe(rs(123_000));
  });

  it('goes negative when deductions exceed the deposit (example B, balance due)', () => {
    expect(
      settlementRefund({
        depositCents: rs(100_000),
        outstandingRentCents: rs(120_000),
        penaltiesCents: rs(20_000),
        maintenanceCents: 0,
        damagesCents: 0,
      }),
    ).toBe(-rs(40_000));
  });

  it('charges replacement cost for missing and damaged items', () => {
    const base = { quantityExpected: 4, replacementCostCents: rs(2_500) };
    expect(damageDeduction({ ...base, quantityFound: 4, condition: 'GOOD' })).toBe(0);
    expect(damageDeduction({ ...base, quantityFound: 3, condition: 'GOOD' })).toBe(rs(2_500));
    expect(damageDeduction({ ...base, quantityFound: 4, condition: 'DAMAGED' })).toBe(rs(2_500));
    expect(damageDeduction({ ...base, quantityFound: 0, condition: 'MISSING' })).toBe(rs(10_000));
  });

  it('matches the handover 4.9 examples', () => {
    expect(damageDeduction({ quantityExpected: 3, quantityFound: 2, condition: 'GOOD', replacementCostCents: rs(6_000) })).toBe(600_000);
    expect(damageDeduction({ quantityExpected: 1, quantityFound: 1, condition: 'DAMAGED', replacementCostCents: rs(70_000) })).toBe(7_000_000);
    expect(damageDeduction({ quantityExpected: 1, quantityFound: 1, condition: 'MISSING', replacementCostCents: rs(120_000) })).toBe(12_000_000);
  });
});

describe('invoice status', () => {
  const base = { amountCents: rs(100), paidCents: 0, dueDate: '2026-12-05', sent: true };

  it('is overdue once past due with a balance, even when partly paid', () => {
    expect(deriveInvoiceStatus({ ...base, current: 'SENT', today: '2026-12-06' })).toBe('OVERDUE');
    expect(
      deriveInvoiceStatus({ ...base, paidCents: rs(40), current: 'PARTLY_PAID', today: '2026-12-06' }),
    ).toBe('OVERDUE');
  });

  it('is not overdue on the due date itself', () => {
    expect(deriveInvoiceStatus({ ...base, current: 'SENT', today: '2026-12-05' })).toBe('SENT');
  });

  it('is paid when fully settled and keeps VOID', () => {
    expect(
      deriveInvoiceStatus({ ...base, paidCents: rs(100), current: 'OVERDUE', today: '2026-12-06' }),
    ).toBe('PAID');
    expect(deriveInvoiceStatus({ ...base, current: 'VOID', today: '2026-12-06' })).toBe('VOID');
  });

  it('is DRAFT until sent', () => {
    expect(deriveInvoiceStatus({ ...base, sent: false, current: 'DRAFT', today: '2026-12-01' })).toBe('DRAFT');
  });
});
