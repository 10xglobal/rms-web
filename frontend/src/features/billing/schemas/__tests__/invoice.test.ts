import { describe, expect, it } from "vitest";
import { createInvoiceSchema } from "../invoice";

const valid = {
  leaseId: "lse_1",
  type: "MAINTENANCE" as const,
  description: "Door lock replacement",
  amount: "4,500.00",
  issueDate: "2026-12-02",
  dueDate: "2026-12-16",
  period: "",
};

describe("createInvoiceSchema", () => {
  it("accepts a valid maintenance invoice", () => {
    expect(createInvoiceSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects a zero or malformed amount", () => {
    expect(createInvoiceSchema.safeParse({ ...valid, amount: "0" }).success).toBe(false);
    expect(createInvoiceSchema.safeParse({ ...valid, amount: "12.345" }).success).toBe(false);
  });

  it("rejects a due date before the issue date", () => {
    const result = createInvoiceSchema.safeParse({ ...valid, dueDate: "2026-12-01" });
    expect(result.success).toBe(false);
  });

  it("requires a billing month for rent invoices", () => {
    expect(createInvoiceSchema.safeParse({ ...valid, type: "RENT" }).success).toBe(false);
    expect(
      createInvoiceSchema.safeParse({ ...valid, type: "RENT", period: "2026-12" }).success,
    ).toBe(true);
  });
});
