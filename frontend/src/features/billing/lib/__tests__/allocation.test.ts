import { describe, expect, it } from "vitest";
import type { OutstandingCharge } from "@/lib/api/types";
import {
  autoAllocate,
  chargeKey,
  evaluateManual,
  inputsFromPreview,
  toManualAllocations,
  totalOutstanding,
} from "../allocation";

const penalty: OutstandingCharge = {
  kind: "PENALTY",
  targetType: "PENALTY",
  invoiceId: null,
  penaltyId: "pen_1",
  label: "Penalty INV-1",
  date: "2026-11-14",
  outstandingCents: 50_000,
};
const rentOld: OutstandingCharge = {
  kind: "RENT",
  targetType: "INVOICE",
  invoiceId: "inv_1",
  penaltyId: null,
  label: "Rent 2026-10",
  date: "2026-10-05",
  outstandingCents: 10_000_000,
};
const rentNew: OutstandingCharge = {
  ...rentOld,
  invoiceId: "inv_2",
  label: "Rent 2026-11",
  date: "2026-11-05",
};
const upkeep: OutstandingCharge = {
  kind: "MAINTENANCE",
  targetType: "INVOICE",
  invoiceId: "inv_3",
  penaltyId: null,
  label: "Plumbing",
  date: "2026-11-20",
  outstandingCents: 2_500_000,
};
const charges = [penalty, rentOld, rentNew, upkeep];

describe("autoAllocate", () => {
  it("clears a payment that exactly matches everything owed", () => {
    const total = totalOutstanding(charges);
    const result = autoAllocate(charges, total);
    expect(result.lines).toHaveLength(4);
    expect(result.unallocatedCents).toBe(0);
    expect(result.allocatedCents).toBe(total);
  });

  it("pays the penalty first, then the oldest rent (partial payment)", () => {
    const result = autoAllocate(charges, 5_000_000);
    expect(result.lines.map((l) => [l.charge.label, l.amountCents])).toEqual([
      ["Penalty INV-1", 50_000],
      ["Rent 2026-10", 4_950_000],
    ]);
    expect(result.unallocatedCents).toBe(0);
  });

  it("stops inside a charge when money runs out and leaves later charges untouched", () => {
    const result = autoAllocate(charges, 49_999);
    expect(result.lines).toEqual([{ charge: penalty, amountCents: 49_999 }]);
  });

  it("keeps the overpayment as credit", () => {
    const total = totalOutstanding(charges);
    const result = autoAllocate(charges, total + 12_345);
    expect(result.allocatedCents).toBe(total);
    expect(result.unallocatedCents).toBe(12_345);
  });

  it("handles no charges, zero and negative amounts", () => {
    expect(autoAllocate([], 1_000)).toEqual({
      lines: [],
      allocatedCents: 0,
      unallocatedCents: 1_000,
    });
    expect(autoAllocate(charges, 0).lines).toEqual([]);
    expect(autoAllocate(charges, -5).unallocatedCents).toBe(0);
  });

  it("skips charges with nothing outstanding", () => {
    const settled = { ...rentOld, outstandingCents: 0 };
    const result = autoAllocate([settled, rentNew], 100);
    expect(result.lines).toEqual([{ charge: rentNew, amountCents: 100 }]);
  });

  it("never produces fractional cents", () => {
    for (const line of autoAllocate(charges, 7_777_777).lines) {
      expect(Number.isInteger(line.amountCents)).toBe(true);
    }
  });
});

describe("evaluateManual", () => {
  const key = chargeKey;

  it("accepts a valid override and keeps the difference as credit", () => {
    const result = evaluateManual(charges, { [key(rentNew)]: "1,000.50" }, 200_000);
    expect(result.valid).toBe(true);
    expect(result.lines).toEqual([{ charge: rentNew, amountCents: 100_050 }]);
    expect(result.unallocatedCents).toBe(99_950);
  });

  it("rejects an amount above what the item owes", () => {
    const result = evaluateManual(charges, { [key(penalty)]: "501.00" }, 1_000_000);
    expect(result.valid).toBe(false);
    expect(result.errors[key(penalty)]).toContain("More than owed");
  });

  it("rejects allocating more than the payment", () => {
    const result = evaluateManual(
      charges,
      { [key(rentOld)]: "600.00", [key(rentNew)]: "600.00" },
      100_000,
    );
    expect(result.valid).toBe(false);
    expect(result.formError).toContain("more than the payment");
  });

  it("requires at least one line", () => {
    const result = evaluateManual(charges, {}, 100_000);
    expect(result.valid).toBe(false);
    expect(result.formError).toMatch(/at least one/i);
  });

  it("flags unparseable and negative text per row", () => {
    const result = evaluateManual(charges, { [key(penalty)]: "abc", [key(rentOld)]: "-5" }, 1_000);
    expect(result.errors[key(penalty)]).toBeDefined();
    expect(result.errors[key(rentOld)]).toBeDefined();
    expect(result.valid).toBe(false);
  });

  it("ignores blank and zero rows", () => {
    const result = evaluateManual(
      charges,
      { [key(penalty)]: "0", [key(rentOld)]: " ", [key(upkeep)]: "10" },
      5_000,
    );
    expect(result.lines).toEqual([{ charge: upkeep, amountCents: 1_000 }]);
    expect(result.valid).toBe(true);
  });

  it("allows an exact full allocation with no credit", () => {
    const result = evaluateManual(charges, { [key(penalty)]: "500.00" }, 50_000);
    expect(result.valid).toBe(true);
    expect(result.unallocatedCents).toBe(0);
  });
});

describe("helpers", () => {
  it("round trips an automatic preview into editable inputs", () => {
    const preview = autoAllocate(charges, 5_000_005);
    const inputs = inputsFromPreview(preview);
    expect(inputs[chargeKey(penalty)]).toBe("500.00");
    expect(inputs[chargeKey(rentOld)]).toBe("49500.05");
    const manual = evaluateManual(charges, inputs, 5_000_005);
    expect(manual.valid).toBe(true);
    expect(manual.lines.map((l) => l.amountCents)).toEqual(preview.lines.map((l) => l.amountCents));
  });

  it("builds the request allocations with the right target id", () => {
    const out = toManualAllocations([
      { charge: penalty, amountCents: 1 },
      { charge: rentOld, amountCents: 2 },
    ]);
    expect(out).toEqual([
      { targetType: "PENALTY", penaltyId: "pen_1", amountCents: 1 },
      { targetType: "INVOICE", invoiceId: "inv_1", amountCents: 2 },
    ]);
  });
});
