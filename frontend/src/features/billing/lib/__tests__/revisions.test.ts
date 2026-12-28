import { describe, expect, it } from "vitest";
import type { Lease } from "@/lib/api/types";
import { revisedRent, upcomingRevisions } from "../revisions";

function lease(over: Partial<Lease>): Lease {
  return {
    id: "lse_1",
    unitId: "unt_1",
    unitNo: "3A",
    tenantId: "tnt_1",
    tenantName: "A Tenant",
    startDate: "2025-12-20",
    endDate: "2027-12-19",
    monthlyRentCents: 125_000_00,
    initialRentCents: 125_000_00,
    depositCents: 250_000_00,
    dueDay: 5,
    status: "ACTIVE",
    nextRevisionDate: "2026-12-20",
    rentIncreaseBps: null,
    moveOutDate: null,
    daysToExpiry: 400,
    hasAgreement: true,
    createdAt: "2025-12-01T00:00:00Z",
    ...over,
  };
}

describe("revisedRent", () => {
  it("adds 10 percent", () => {
    expect(revisedRent(125_000_00, 1000)).toBe(137_500_00);
  });

  it("rounds half up to the nearest cent", () => {
    // 1 cent x 10% = 0.1 cent, rounds down. 5 cents x 10% = 0.5 cent, rounds up to 1.
    expect(revisedRent(1, 1000)).toBe(1);
    expect(revisedRent(5, 1000)).toBe(6);
    expect(revisedRent(4, 1000)).toBe(4);
  });

  it("returns the same rent for a zero rate", () => {
    expect(revisedRent(99_999, 0)).toBe(99_999);
  });
});

describe("upcomingRevisions", () => {
  const today = "2026-12-02";

  it("includes revisions inside the window, soonest first, and excludes the rest", () => {
    const rows = upcomingRevisions(
      [
        lease({ id: "a", unitNo: "1", nextRevisionDate: "2027-01-31" }),
        lease({ id: "b", unitNo: "2", nextRevisionDate: "2026-12-02" }),
        lease({ id: "c", unitNo: "3", nextRevisionDate: "2027-02-01" }),
        lease({ id: "d", unitNo: "4", nextRevisionDate: "2026-12-01" }),
      ],
      today,
      60,
      1000,
    );
    expect(rows.map((r) => r.lease.id)).toEqual(["b", "a"]);
    expect(rows[0]?.daysAway).toBe(0);
    expect(rows[1]?.daysAway).toBe(60);
  });

  it("skips leases that are not active or that end before the anniversary", () => {
    const rows = upcomingRevisions(
      [
        lease({ id: "a", status: "MOVE_OUT" }),
        lease({ id: "b", endDate: "2026-12-10" }),
        lease({ id: "c" }),
      ],
      today,
      60,
      1000,
    );
    expect(rows.map((r) => r.lease.id)).toEqual(["c"]);
  });

  it("uses the lease override rate before the default", () => {
    const [row] = upcomingRevisions([lease({ rentIncreaseBps: 500 })], today, 60, 1000);
    expect(row?.rateBps).toBe(500);
    expect(row?.newRentCents).toBe(131_250_00);
  });
});
