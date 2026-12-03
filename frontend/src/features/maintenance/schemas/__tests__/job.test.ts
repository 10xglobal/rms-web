import { describe, expect, it } from "vitest";
import {
  costLineFormDefaults,
  costLineFormSchema,
  jobFormDefaults,
  jobFormSchema,
  toCostLineRequest,
  toCreateJobRequest,
} from "../job";

describe("jobFormSchema", () => {
  const valid = {
    ...jobFormDefaults,
    unitId: "u1",
    title: "Leaking tap",
    description: "Kitchen tap drips all night",
  };

  it("accepts a complete job", () => {
    expect(jobFormSchema.safeParse(valid).success).toBe(true);
  });

  it("asks for a unit, a title and a description", () => {
    const result = jobFormSchema.safeParse({ ...jobFormDefaults });
    expect(result.success).toBe(false);
    const fields = result.success ? [] : result.error.issues.map((i) => i.path[0]);
    expect(fields).toEqual(expect.arrayContaining(["unitId", "title", "description"]));
  });

  it("turns an empty assignee into null", () => {
    expect(toCreateJobRequest(valid).assignedToId).toBeNull();
    expect(toCreateJobRequest({ ...valid, assignedToId: "m1" }).assignedToId).toBe("m1");
  });

  it("trims text", () => {
    expect(toCreateJobRequest({ ...valid, title: "  Leaking tap  " }).title).toBe("Leaking tap");
  });
});

describe("costLineFormSchema", () => {
  const valid = { ...costLineFormDefaults, description: "Plumber visit", unitCost: "2,500.50" };

  it("accepts decimal quantities and formatted money", () => {
    expect(costLineFormSchema.safeParse({ ...valid, quantity: "1.5" }).success).toBe(true);
    expect(toCostLineRequest({ ...valid, quantity: "1.5" })).toEqual({
      type: "LABOUR",
      description: "Plumber visit",
      quantity: 1.5,
      unitCostCents: 250_050,
    });
  });

  it("rejects zero, negative and malformed values", () => {
    expect(costLineFormSchema.safeParse({ ...valid, quantity: "0" }).success).toBe(false);
    expect(costLineFormSchema.safeParse({ ...valid, quantity: "-1" }).success).toBe(false);
    expect(costLineFormSchema.safeParse({ ...valid, quantity: "1.555" }).success).toBe(false);
    expect(costLineFormSchema.safeParse({ ...valid, unitCost: "0" }).success).toBe(false);
    expect(costLineFormSchema.safeParse({ ...valid, unitCost: "abc" }).success).toBe(false);
  });
});
