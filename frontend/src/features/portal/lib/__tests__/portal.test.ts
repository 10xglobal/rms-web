import { describe, expect, it } from "vitest";
import type { Invoice, Lease } from "@/lib/api/types";
import {
  currentLease,
  monthRange,
  nextDueDate,
  paymentReference,
  statementMonths,
  unpaidInvoices,
} from "../portal";

const lease = (id: string, status: Lease["status"], startDate: string) =>
  ({ id, status, startDate }) as Lease;
const invoice = (status: Invoice["status"], dueDate: string, balanceCents: number) =>
  ({ status, dueDate, balanceCents }) as Invoice;

describe("currentLease", () => {
  it("prefers an active lease over a newer closed one", () => {
    const leases = [lease("a", "CLOSED", "2026-01-01"), lease("b", "ACTIVE", "2025-01-01")];
    expect(currentLease(leases)?.id).toBe("b");
  });
  it("falls back to the most recent lease", () => {
    const leases = [lease("a", "CLOSED", "2024-01-01"), lease("b", "CLOSED", "2025-06-01")];
    expect(currentLease(leases)?.id).toBe("b");
  });
  it("returns null with no leases", () => {
    expect(currentLease([])).toBeNull();
  });
});

describe("unpaid invoices", () => {
  const invoices = [
    invoice("PAID", "2026-10-05", 0),
    invoice("OVERDUE", "2026-11-05", 50_000),
    invoice("SENT", "2026-12-05", 100_000),
    invoice("DRAFT", "2026-12-20", 100_000),
    invoice("VOID", "2026-09-05", 100_000),
  ];
  it("keeps only invoices still owing money, soonest first", () => {
    expect(unpaidInvoices(invoices).map((i) => i.dueDate)).toEqual(["2026-11-05", "2026-12-05"]);
  });
  it("next due date can be an overdue one", () => {
    expect(nextDueDate(invoices)).toBe("2026-11-05");
    expect(nextDueDate([])).toBeNull();
  });
});

describe("payment reference", () => {
  it("uses the invoice number when there is one", () => {
    expect(paymentReference("A-101", "INV-2026-000123")).toBe("A-101 INV-2026-000123");
    expect(paymentReference("A-101")).toBe("RENT A-101");
  });
});

describe("statement months", () => {
  it("lists months newest first, across a year end", () => {
    expect(statementMonths("2026-10-15", "2027-01-20")).toEqual([
      "2027-01",
      "2026-12",
      "2026-11",
      "2026-10",
    ]);
  });
  it("is capped", () => {
    expect(statementMonths("2020-01-01", "2026-12-04", 6)).toHaveLength(6);
  });
  it("gives the first and last day of a month", () => {
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2028-02").to).toBe("2028-02-29");
  });
});
