import { describe, expect, it } from "vitest";
import { inspectionFormSchema, toInspectionRequest } from "../inspection";

const valid = { type: "MOVE_IN", leaseId: "lease_1", date: "2026-12-03", notes: "" } as const;

describe("inspectionFormSchema", () => {
  it("accepts a move-in for a lease", () => {
    expect(inspectionFormSchema.safeParse(valid).success).toBe(true);
  });

  it("asks for a lease and a real date", () => {
    expect(inspectionFormSchema.safeParse({ ...valid, leaseId: "" }).success).toBe(false);
    expect(inspectionFormSchema.safeParse({ ...valid, date: "" }).success).toBe(false);
    expect(inspectionFormSchema.safeParse({ ...valid, date: "03/12/2026" }).success).toBe(false);
  });

  it("only knows move-in and move-out", () => {
    expect(inspectionFormSchema.safeParse({ ...valid, type: "ANNUAL" }).success).toBe(false);
  });

  it("sends blank notes as null", () => {
    expect(toInspectionRequest({ ...valid, notes: "   " }).notes).toBeNull();
    expect(toInspectionRequest({ ...valid, notes: " Meter 4821 " }).notes).toBe("Meter 4821");
  });
});
