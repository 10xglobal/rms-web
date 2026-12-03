import { describe, expect, it } from "vitest";
import type { Expense } from "@/lib/api/types";
import {
  categoryFormSchema,
  expenseFormDefaults,
  expenseFormSchema,
  toExpenseRequest,
} from "../expense";

const valid = {
  categoryId: "c1",
  amount: "125,000.50",
  date: "2026-12-02",
  vendor: " Ceylon Guards ",
  description: "Security contract December",
  recurring: true,
};

describe("expenseFormSchema", () => {
  it("accepts a complete expense and converts to integer cents", () => {
    expect(expenseFormSchema.safeParse(valid).success).toBe(true);
    expect(toExpenseRequest(valid)).toEqual({
      categoryId: "c1",
      amountCents: 12_500_050,
      date: "2026-12-02",
      vendor: "Ceylon Guards",
      description: "Security contract December",
      recurring: true,
    });
  });

  it("rejects missing, zero or malformed values", () => {
    const fields = (v: object) => {
      const result = expenseFormSchema.safeParse(v);
      return result.success ? [] : result.error.issues.map((i) => i.path[0]);
    };
    expect(fields({ ...valid, categoryId: "" })).toContain("categoryId");
    expect(fields({ ...valid, amount: "0" })).toContain("amount");
    expect(fields({ ...valid, amount: "ten" })).toContain("amount");
    expect(fields({ ...valid, date: "02/12/2026" })).toContain("date");
    expect(fields({ ...valid, vendor: "  " })).toContain("vendor");
    expect(fields({ ...valid, description: "" })).toContain("description");
  });

  it("prefills from an existing expense", () => {
    const expense: Expense = {
      id: "e1",
      categoryId: "c1",
      categoryName: "Security",
      amountCents: 21_000_000,
      date: "2026-11-01",
      vendor: "Ceylon Guards",
      description: "Contract",
      recurring: true,
      receiptFile: null,
      createdById: "u1",
    };
    expect(expenseFormDefaults("2026-12-03", expense).amount).toBe("210000.00");
    expect(expenseFormDefaults("2026-12-03").date).toBe("2026-12-03");
  });
});

describe("categoryFormSchema", () => {
  it("needs a short name", () => {
    expect(categoryFormSchema.safeParse({ name: "A", recurringDefault: false }).success).toBe(
      false,
    );
    expect(
      categoryFormSchema.safeParse({ name: "Gardening", recurringDefault: true }).success,
    ).toBe(true);
  });
});
