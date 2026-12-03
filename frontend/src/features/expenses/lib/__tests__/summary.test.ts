import { describe, expect, it } from "vitest";
import type { Expense } from "@/lib/api/types";
import {
  inMonth,
  monthDelta,
  monthLabel,
  monthsWithExpenses,
  previousMonth,
  recurringMonthlyCents,
  totalCents,
  totalsByCategory,
  usageByCategory,
} from "../summary";

function expense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: "e1",
    categoryId: "c1",
    categoryName: "Utilities",
    amountCents: 100_000,
    date: "2026-12-01",
    vendor: "CEB",
    description: "Electricity",
    recurring: false,
    receiptFile: null,
    createdById: "u1",
    ...overrides,
  };
}

describe("months", () => {
  it("formats and steps back across a year", () => {
    expect(monthLabel("2026-12")).toBe("Dec 2026");
    expect(monthLabel("2027-01")).toBe("Jan 2027");
    expect(previousMonth("2026-12")).toBe("2026-11");
    expect(previousMonth("2027-01")).toBe("2026-12");
  });

  it("lists months with expenses, newest first", () => {
    const list = [
      expense({ date: "2026-10-05" }),
      expense({ date: "2026-12-01" }),
      expense({ date: "2026-12-20" }),
      expense({ date: "2026-11-15" }),
    ];
    expect(monthsWithExpenses(list)).toEqual(["2026-12", "2026-11", "2026-10"]);
    expect(inMonth(list, "2026-12")).toHaveLength(2);
  });
});

describe("totals", () => {
  it("adds integer cents without drift", () => {
    expect(totalCents([{ amountCents: 10 }, { amountCents: 20 }, { amountCents: 30 }])).toBe(60);
  });

  it("groups by category, biggest first, with shares", () => {
    const rows = totalsByCategory([
      expense({ categoryId: "c1", categoryName: "Utilities", amountCents: 25_000 }),
      expense({ categoryId: "c2", categoryName: "Salaries", amountCents: 70_000 }),
      expense({ categoryId: "c1", categoryName: "Utilities", amountCents: 5_000 }),
    ]);
    expect(rows.map((r) => [r.name, r.totalCents, r.count, r.percent])).toEqual([
      ["Salaries", 70_000, 1, 70],
      ["Utilities", 30_000, 2, 30],
    ]);
  });

  it("has no shares for an empty list", () => {
    expect(totalsByCategory([])).toEqual([]);
  });

  it("compares against the previous month", () => {
    expect(monthDelta(120_000, 100_000)).toBe(20);
    expect(monthDelta(75_000, 100_000)).toBe(-25);
    expect(monthDelta(50_000, 0)).toBeUndefined();
  });
});

describe("recurring expenses", () => {
  it("counts the latest expense of each recurring series once", () => {
    const list = [
      expense({
        id: "a1",
        vendor: "Ceylon Guards",
        categoryId: "sec",
        amountCents: 200_000,
        date: "2026-10-01",
        recurring: true,
      }),
      expense({
        id: "a2",
        vendor: "Ceylon Guards",
        categoryId: "sec",
        amountCents: 210_000,
        date: "2026-11-01",
        recurring: true,
      }),
      expense({
        id: "b1",
        vendor: "Payroll",
        categoryId: "sal",
        amountCents: 400_000,
        date: "2026-11-01",
        recurring: true,
      }),
      expense({
        id: "c1",
        vendor: "Plumber",
        categoryId: "rep",
        amountCents: 9_000_000,
        date: "2026-11-02",
        recurring: false,
      }),
    ];
    expect(recurringMonthlyCents(list)).toBe(610_000);
  });

  it("stops counting a series once its latest copy is no longer recurring", () => {
    const list = [
      expense({ vendor: "Old vendor", date: "2026-10-01", recurring: true }),
      expense({ id: "e2", vendor: "Old vendor", date: "2026-11-01", recurring: false }),
    ];
    expect(recurringMonthlyCents(list)).toBe(0);
  });
});

describe("category usage", () => {
  it("counts expenses per category, including unused ones", () => {
    const usage = usageByCategory(
      [
        { id: "c1", name: "Utilities", recurringDefault: true },
        { id: "c2", name: "Other", recurringDefault: false },
      ],
      [
        expense({ categoryId: "c1", amountCents: 500 }),
        expense({ categoryId: "c1", amountCents: 700 }),
      ],
    );
    expect(usage.get("c1")).toEqual({ count: 2, totalCents: 1200 });
    expect(usage.get("c2")).toEqual({ count: 0, totalCents: 0 });
  });
});
