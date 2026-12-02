import { describe, expect, it } from "vitest";
import {
  defaultEndDate,
  leaseTermsSchema,
  renewLeaseSchema,
  terminateLeaseSchema,
  type LeaseTermsValues,
} from "../lease";

const terms: LeaseTermsValues = {
  startDate: "2026-12-01",
  endDate: "2027-11-30",
  monthlyRent: "125,000.00",
  deposit: "250000",
  dueDay: "5",
};

function paths(result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) {
  return result.success ? [] : (result.error?.issues.map((i) => i.path.join(".")) ?? []);
}

describe("lease terms schema", () => {
  it("accepts valid terms", () => {
    expect(leaseTermsSchema.safeParse(terms).success).toBe(true);
  });

  it("requires the end date to follow the start date", () => {
    expect(paths(leaseTermsSchema.safeParse({ ...terms, endDate: "2026-12-01" }))).toEqual([
      "endDate",
    ]);
    expect(paths(leaseTermsSchema.safeParse({ ...terms, endDate: "2026-01-01" }))).toEqual([
      "endDate",
    ]);
  });

  it("rejects a zero rent but allows a zero deposit", () => {
    expect(paths(leaseTermsSchema.safeParse({ ...terms, monthlyRent: "0" }))).toEqual([
      "monthlyRent",
    ]);
    expect(leaseTermsSchema.safeParse({ ...terms, deposit: "0" }).success).toBe(true);
  });

  it("limits the due day to 1 to 28", () => {
    expect(paths(leaseTermsSchema.safeParse({ ...terms, dueDay: "29" }))).toEqual(["dueDay"]);
    expect(paths(leaseTermsSchema.safeParse({ ...terms, dueDay: "0" }))).toEqual(["dueDay"]);
    expect(paths(leaseTermsSchema.safeParse({ ...terms, dueDay: "1.5" }))).toEqual(["dueDay"]);
  });

  it("rejects malformed money", () => {
    expect(paths(leaseTermsSchema.safeParse({ ...terms, monthlyRent: "12.345" }))).toEqual([
      "monthlyRent",
    ]);
  });
});

describe("defaultEndDate", () => {
  it("ends the day before the first anniversary", () => {
    expect(defaultEndDate("2026-12-01")).toBe("2027-11-30");
    expect(defaultEndDate("2027-01-01")).toBe("2027-12-31");
  });

  it("returns an empty string for an invalid date", () => {
    expect(defaultEndDate("")).toBe("");
  });
});

describe("renew and terminate schemas", () => {
  it("requires the renewal to extend the lease", () => {
    const schema = renewLeaseSchema("2027-11-30");
    expect(schema.safeParse({ endDate: "2028-11-30", monthlyRent: "" }).success).toBe(true);
    expect(paths(schema.safeParse({ endDate: "2027-11-30", monthlyRent: "" }))).toEqual([
      "endDate",
    ]);
    expect(paths(schema.safeParse({ endDate: "2028-11-30", monthlyRent: "abc" }))).toEqual([
      "monthlyRent",
    ]);
  });

  it("requires a reason to terminate", () => {
    expect(
      paths(terminateLeaseSchema.safeParse({ moveOutDate: "2027-01-31", reason: "" })),
    ).toEqual(["reason"]);
    expect(
      terminateLeaseSchema.safeParse({ moveOutDate: "2027-01-31", reason: "Relocating" }).success,
    ).toBe(true);
  });
});
