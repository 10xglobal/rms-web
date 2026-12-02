import { describe, expect, it } from "vitest";
import type { Penalty } from "@/lib/api/types";
import { canWaive, penaltyOutstanding, penaltyWaived, summarizeByInvoice } from "../summary";

function penalty(over: Partial<Penalty>): Penalty {
  return {
    id: "pen_1",
    leaseId: "lse_1",
    tenantName: "A Tenant",
    unitNo: "3A",
    invoiceId: "inv_1",
    invoiceNumber: "INV-2026-000001",
    date: "2026-11-10",
    overdueBaseCents: 10_000_00,
    rateBps: 100,
    amountCents: 1_000_00,
    paidCents: 0,
    status: "ACCRUED",
    waivedById: null,
    waiveReason: null,
    waivedAt: null,
    ...over,
  };
}

describe("penalty helpers", () => {
  it("computes what is still owed and what was waived", () => {
    const partly = penalty({ status: "PARTLY_PAID", paidCents: 400_00 });
    expect(penaltyOutstanding(partly)).toBe(600_00);
    const waived = penalty({ status: "WAIVED", paidCents: 400_00 });
    expect(penaltyOutstanding(waived)).toBe(0);
    expect(penaltyWaived(waived)).toBe(600_00);
  });

  it("only allows waiving penalties that still owe money", () => {
    expect(canWaive(penalty({ status: "ACCRUED" }))).toBe(true);
    expect(canWaive(penalty({ status: "PARTLY_PAID" }))).toBe(true);
    expect(canWaive(penalty({ status: "PAID" }))).toBe(false);
    expect(canWaive(penalty({ status: "WAIVED" }))).toBe(false);
  });
});

describe("summarizeByInvoice", () => {
  it("groups daily penalties and totals them", () => {
    const rows = summarizeByInvoice([
      penalty({ id: "a", date: "2026-11-10", amountCents: 1_000_00 }),
      penalty({
        id: "b",
        date: "2026-11-11",
        amountCents: 1_000_00,
        paidCents: 1_000_00,
        status: "PAID",
      }),
      penalty({ id: "c", invoiceId: "inv_2", invoiceNumber: "INV-2", date: "2026-11-20" }),
    ]);
    expect(rows.map((r) => r.invoiceId)).toEqual(["inv_2", "inv_1"]);
    const first = rows[1];
    expect(first).toMatchObject({
      days: 2,
      chargedCents: 2_000_00,
      paidCents: 1_000_00,
      outstandingCents: 1_000_00,
      status: "ACCRUED",
      lastDate: "2026-11-11",
    });
  });

  it("marks an invoice WAIVED when only waivers cleared it, PAID when paid", () => {
    const waived = summarizeByInvoice([penalty({ status: "WAIVED" })]);
    expect(waived[0]?.status).toBe("WAIVED");
    const paid = summarizeByInvoice([penalty({ status: "PAID", paidCents: 1_000_00 })]);
    expect(paid[0]?.status).toBe("PAID");
  });

  it("returns an empty list for no penalties", () => {
    expect(summarizeByInvoice([])).toEqual([]);
  });
});
