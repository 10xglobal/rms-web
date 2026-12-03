import { describe, expect, it } from "vitest";
import type { Signature } from "@/lib/api/types";
import {
  isIssue,
  signatureState,
  signerTypesFor,
  suggestDeduction,
  summarizeLines,
} from "../inspections";
import { groupByCategory, itemsNeedingAttention, replacementValueCents } from "../inventory";

const base = { quantityExpected: 2, quantityFound: 2, replacementCostCents: 50_000 };

describe("suggestDeduction", () => {
  it("charges nothing for an item in the same state", () => {
    expect(suggestDeduction({ ...base, condition: "GOOD" })).toBe(0);
    expect(suggestDeduction({ ...base, condition: "FAIR" })).toBe(0);
  });
  it("charges one replacement for a damaged item that remains", () => {
    expect(suggestDeduction({ ...base, condition: "DAMAGED" })).toBe(50_000);
  });
  it("charges each missing unit, and a missing item counts every unit", () => {
    expect(suggestDeduction({ ...base, quantityFound: 1, condition: "GOOD" })).toBe(50_000);
    expect(suggestDeduction({ ...base, quantityFound: 2, condition: "MISSING" })).toBe(100_000);
  });
  it("adds the damaged charge on top of missing units", () => {
    expect(suggestDeduction({ ...base, quantityFound: 1, condition: "DAMAGED" })).toBe(100_000);
  });
  it("never goes negative when more are found than expected", () => {
    expect(suggestDeduction({ ...base, quantityFound: 5, condition: "GOOD" })).toBe(0);
  });
});

describe("inspection summary", () => {
  const lines = [
    { id: "a", condition: "GOOD", quantityExpected: 1, quantityFound: 1, deductionCents: 0 },
    {
      id: "b",
      condition: "DAMAGED",
      quantityExpected: 1,
      quantityFound: 1,
      deductionCents: 40_000,
    },
    {
      id: "c",
      condition: "MISSING",
      quantityExpected: 3,
      quantityFound: 0,
      deductionCents: 90_000,
    },
    { id: "d", condition: "GOOD", quantityExpected: 3, quantityFound: 2, deductionCents: 10_000 },
  ] as const;

  it("flags damaged, missing and short lines", () => {
    expect(lines.map(isIssue)).toEqual([false, true, true, true]);
  });
  it("counts checked lines, issues and the deduction total", () => {
    expect(summarizeLines(lines, new Set(["a", "b"]))).toEqual({
      total: 4,
      checked: 2,
      issues: 3,
      damaged: 1,
      missing: 2,
      deductionCents: 140_000,
    });
  });
});

describe("signatures", () => {
  const sig = (signerType: "TENANT" | "MANAGER") => ({ signerType }) as Signature;
  it("is complete only with both parties", () => {
    expect(signatureState([]).complete).toBe(false);
    expect(signatureState([sig("TENANT")]).complete).toBe(false);
    const both = signatureState([sig("TENANT"), sig("MANAGER")]);
    expect(both.complete).toBe(true);
    expect(both.tenant).not.toBeNull();
  });
  it("lets a tenant sign only as the tenant", () => {
    expect(signerTypesFor("TENANT")).toEqual(["TENANT"]);
    expect(signerTypesFor("MANAGER")).toEqual(["MANAGER", "TENANT"]);
    expect(signerTypesFor("MAINTENANCE")).toEqual([]);
    expect(signerTypesFor("ACCOUNTANT")).toEqual([]);
  });
});

describe("inventory helpers", () => {
  const items = [
    { category: "KEY", quantity: 3, replacementCostCents: 150_000, condition: "GOOD" },
    { category: "FURNITURE", quantity: 2, replacementCostCents: 9_500_000, condition: "DAMAGED" },
    { category: "KEY", quantity: 1, replacementCostCents: 50_000, condition: "MISSING" },
    { category: "APPLIANCE", quantity: 1, replacementCostCents: 4_500_000, condition: "POOR" },
  ] as const;

  it("groups by category in the fixed order and drops empty groups", () => {
    const groups = groupByCategory(items);
    expect(groups.map((g) => g.label)).toEqual(["Furniture", "Appliances", "Keys"]);
    expect(groups[2].items).toHaveLength(2);
  });
  it("adds up the replacement value from integer cents", () => {
    expect(replacementValueCents(items)).toBe(3 * 150_000 + 2 * 9_500_000 + 50_000 + 4_500_000);
  });
  it("counts items that need attention", () => {
    expect(itemsNeedingAttention(items)).toBe(3);
  });
});
