import { describe, expect, it } from "vitest";
import {
  allocateOldestFirst,
  damageDeduction,
  dailyPenalty,
  deriveInvoiceStatus,
  revisedRent,
  settlementRefund,
  type Charge,
} from "../domain/rules";

const rs = (n: number) => n * 100;

describe("annual rent increase", () => {
  it("adds 10 percent on the anniversary", () => {
    expect(revisedRent(rs(100_000))).toBe(rs(110_000));
    expect(revisedRent(rs(85_500))).toBe(rs(94_050));
  });

  it("rounds half up to whole cents", () => {
    // 10% of 1 cent is 0.1 cent, rounds down. 10% of 5 cents is 0.5 cent, rounds up.
    expect(revisedRent(1)).toBe(1);
    expect(revisedRent(5)).toBe(6);
  });

  it("honours a per lease rate", () => {
    expect(revisedRent(rs(100_000), 500)).toBe(rs(105_000));
  });
});

describe("late penalty", () => {
  it("charges 1 percent of the overdue balance per day", () => {
    expect(dailyPenalty(rs(100_000))).toBe(rs(1_000));
    expect(dailyPenalty(rs(45_250))).toBe(rs(452.5));
  });

  it("is simple, so the same balance gives the same daily charge", () => {
    const balance = rs(100_000);
    const tenDays = Array.from({ length: 10 }, () => dailyPenalty(balance)).reduce(
      (a, b) => a + b,
      0,
    );
    expect(tenDays).toBe(rs(10_000));
  });

  it("is zero when nothing is overdue", () => {
    expect(dailyPenalty(0)).toBe(0);
  });
});

describe("payment allocation", () => {
  const charges: Charge[] = [
    {
      kind: "RENT",
      targetType: "INVOICE",
      id: "inv_2",
      date: "2026-11-05",
      outstandingCents: rs(100_000),
      label: "Rent 2026-11",
    },
    {
      kind: "RENT",
      targetType: "INVOICE",
      id: "inv_1",
      date: "2026-10-05",
      outstandingCents: rs(100_000),
      label: "Rent 2026-10",
    },
    {
      kind: "MAINTENANCE",
      targetType: "INVOICE",
      id: "inv_m",
      date: "2026-09-01",
      outstandingCents: rs(8_000),
      label: "Maintenance",
    },
    {
      kind: "PENALTY",
      targetType: "PENALTY",
      id: "pen_1",
      date: "2026-11-20",
      outstandingCents: rs(3_000),
      label: "Penalty",
    },
  ];

  it("clears penalties first, then rent oldest first, then maintenance", () => {
    const { allocations, unallocatedCents } = allocateOldestFirst(charges, rs(150_000));
    expect(allocations.map((a) => [a.charge.id, a.amountCents])).toEqual([
      ["pen_1", rs(3_000)],
      ["inv_1", rs(100_000)],
      ["inv_2", rs(47_000)],
    ]);
    expect(unallocatedCents).toBe(0);
  });

  it("keeps any overpayment as credit", () => {
    const { allocations, unallocatedCents } = allocateOldestFirst(charges, rs(300_000));
    expect(allocations).toHaveLength(4);
    expect(unallocatedCents).toBe(rs(300_000 - 211_000));
  });

  it("allocates nothing for a zero payment", () => {
    expect(allocateOldestFirst(charges, 0).allocations).toEqual([]);
  });
});

describe("deposit settlement", () => {
  it("refunds the deposit minus every deduction", () => {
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

  it("goes negative when deductions exceed the deposit (balance due)", () => {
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

  it("charges replacement cost for missing and damaged items", () => {
    const base = { quantityExpected: 4, replacementCostCents: rs(2_500) };
    expect(damageDeduction({ ...base, quantityFound: 4, condition: "GOOD" })).toBe(0);
    expect(damageDeduction({ ...base, quantityFound: 3, condition: "GOOD" })).toBe(rs(2_500));
    expect(damageDeduction({ ...base, quantityFound: 4, condition: "DAMAGED" })).toBe(rs(2_500));
    expect(damageDeduction({ ...base, quantityFound: 0, condition: "MISSING" })).toBe(rs(10_000));
  });
});

describe("invoice status", () => {
  const base = { amountCents: rs(100), paidCents: 0, dueDate: "2026-12-05", sent: true };

  it("is overdue once past due with a balance, even when partly paid", () => {
    expect(deriveInvoiceStatus({ ...base, current: "SENT", today: "2026-12-06" })).toBe("OVERDUE");
    expect(
      deriveInvoiceStatus({
        ...base,
        paidCents: rs(40),
        current: "PARTLY_PAID",
        today: "2026-12-06",
      }),
    ).toBe("OVERDUE");
  });

  it("is paid when fully settled and keeps VOID", () => {
    expect(
      deriveInvoiceStatus({ ...base, paidCents: rs(100), current: "OVERDUE", today: "2026-12-06" }),
    ).toBe("PAID");
    expect(deriveInvoiceStatus({ ...base, current: "VOID", today: "2026-12-06" })).toBe("VOID");
  });
});
