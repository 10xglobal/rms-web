import { describe, expect, it } from "vitest";
import type { MaintenanceJob } from "@/lib/api/types";
import {
  NO_FILTERS,
  activeFilterCount,
  canInvoice,
  costsLocked,
  filterJobs,
  groupJobs,
  jobGroup,
  lineTotalCents,
  pipelineKey,
  primaryAction,
  summarizeCosts,
} from "../jobs";

function job(overrides: Partial<MaintenanceJob> = {}): MaintenanceJob {
  return {
    id: "job-1",
    number: "MJ-2026-0001",
    unitId: "u1",
    unitNo: "A-101",
    leaseId: "l1",
    tenantName: "Nimal Perera",
    title: "Leaking tap",
    description: "Kitchen tap leaks",
    priority: "MEDIUM",
    status: "REQUESTED",
    chargeableToTenant: false,
    assignedToId: null,
    assignedToName: null,
    requestedById: null,
    totalCostCents: 0,
    invoiceId: null,
    reportedAt: "2026-12-01T09:00:00+05:30",
    completedAt: null,
    ...overrides,
  };
}

describe("pipelineKey", () => {
  it("maps statuses onto the five step timeline", () => {
    expect(pipelineKey(job({ status: "REQUESTED" }))).toBe("REPORTED");
    expect(pipelineKey(job({ status: "APPROVED" }))).toBe("ASSIGNED");
    expect(pipelineKey(job({ status: "IN_PROGRESS" }))).toBe("IN_PROGRESS");
    expect(pipelineKey(job({ status: "COMPLETED" }))).toBe("COMPLETED");
  });

  it("is Invoiced only once an invoice exists", () => {
    expect(pipelineKey(job({ status: "COMPLETED", invoiceId: "inv-1" }))).toBe("INVOICED");
  });

  it("has no step for a cancelled job", () => {
    expect(pipelineKey(job({ status: "CANCELLED" }))).toBeNull();
  });
});

describe("grouping", () => {
  it("puts completed and cancelled jobs in the closed group", () => {
    expect(jobGroup(job({ status: "COMPLETED" }))).toBe("CLOSED");
    expect(jobGroup(job({ status: "CANCELLED" }))).toBe("CLOSED");
    expect(jobGroup(job({ status: "APPROVED" }))).toBe("ASSIGNED");
  });

  it("sorts open jobs urgent first and closed jobs newest first", () => {
    const groups = groupJobs([
      job({ id: "a", priority: "LOW", reportedAt: "2026-11-01T09:00:00+05:30" }),
      job({ id: "b", priority: "URGENT", reportedAt: "2026-11-20T09:00:00+05:30" }),
      job({ id: "c", status: "COMPLETED", completedAt: "2026-11-05T09:00:00+05:30" }),
      job({ id: "d", status: "COMPLETED", completedAt: "2026-11-25T09:00:00+05:30" }),
    ]);
    expect(groups.REPORTED.map((j) => j.id)).toEqual(["b", "a"]);
    expect(groups.CLOSED.map((j) => j.id)).toEqual(["d", "c"]);
  });
});

describe("filterJobs", () => {
  const jobs = [
    job({
      id: "a",
      title: "Leaking tap",
      priority: "HIGH",
      assignedToId: "m1",
      assignedToName: "Kamal",
    }),
    job({ id: "b", title: "Broken lock", unitNo: "B-204", chargeableToTenant: true }),
  ];

  it("searches title, unit, number and assignee", () => {
    expect(filterJobs(jobs, { ...NO_FILTERS, search: "lock" }).map((j) => j.id)).toEqual(["b"]);
    expect(filterJobs(jobs, { ...NO_FILTERS, search: "b-204" }).map((j) => j.id)).toEqual(["b"]);
    expect(filterJobs(jobs, { ...NO_FILTERS, search: "kamal" }).map((j) => j.id)).toEqual(["a"]);
  });

  it("filters by priority, chargeable and assignee", () => {
    expect(filterJobs(jobs, { ...NO_FILTERS, priority: "HIGH" })).toHaveLength(1);
    expect(filterJobs(jobs, { ...NO_FILTERS, chargeable: "yes" }).map((j) => j.id)).toEqual(["b"]);
    expect(filterJobs(jobs, { ...NO_FILTERS, assignee: "none" }).map((j) => j.id)).toEqual(["b"]);
    expect(filterJobs(jobs, { ...NO_FILTERS, assignee: "m1" }).map((j) => j.id)).toEqual(["a"]);
  });

  it("counts only the filters behind the sheet, not the search", () => {
    expect(
      activeFilterCount({ search: "x", priority: "HIGH", chargeable: "", assignee: "m1" }),
    ).toBe(2);
  });
});

describe("cost lines", () => {
  it("rounds quantity x unit cost to a whole cent", () => {
    expect(lineTotalCents(2, 150_000)).toBe(300_000);
    expect(lineTotalCents(1.5, 99_999)).toBe(149_999);
    expect(lineTotalCents(0.5, 1)).toBe(1);
  });

  it("splits labour and material", () => {
    expect(
      summarizeCosts([
        { type: "LABOUR", totalCents: 300_000 },
        { type: "MATERIAL", totalCents: 45_050 },
        { type: "MATERIAL", totalCents: 4_950 },
      ]),
    ).toEqual({ labourCents: 300_000, materialCents: 50_000, totalCents: 350_000 });
  });
});

describe("actions", () => {
  const base = { invoiceId: null, chargeableToTenant: true, leaseId: "l1", totalCostCents: 5_000 };

  it("walks assign, start, complete for staff", () => {
    expect(primaryAction({ ...base, status: "REQUESTED" }, "MANAGER")).toBe("ASSIGN");
    expect(primaryAction({ ...base, status: "APPROVED" }, "MAINTENANCE")).toBe("START");
    expect(primaryAction({ ...base, status: "IN_PROGRESS" }, "MAINTENANCE")).toBe("COMPLETE");
  });

  it("lets maintenance staff work but not assign or invoice", () => {
    expect(primaryAction({ ...base, status: "REQUESTED" }, "MAINTENANCE")).toBeNull();
    expect(primaryAction({ ...base, status: "COMPLETED" }, "MAINTENANCE")).toBeNull();
  });

  it("offers invoicing to super admin and accountant only when billable", () => {
    expect(primaryAction({ ...base, status: "COMPLETED" }, "SUPER_ADMIN")).toBe("INVOICE");
    expect(primaryAction({ ...base, status: "COMPLETED" }, "ACCOUNTANT")).toBe("INVOICE");
    expect(primaryAction({ ...base, status: "COMPLETED" }, "MANAGER")).toBeNull();
    expect(
      primaryAction({ ...base, status: "COMPLETED", totalCostCents: 0 }, "SUPER_ADMIN"),
    ).toBeNull();
    expect(
      primaryAction({ ...base, status: "COMPLETED", chargeableToTenant: false }, "SUPER_ADMIN"),
    ).toBeNull();
    expect(canInvoice({ ...base, status: "COMPLETED", leaseId: null })).toBe(false);
  });

  it("links to the invoice once it exists", () => {
    expect(primaryAction({ ...base, status: "COMPLETED", invoiceId: "inv-1" }, "ACCOUNTANT")).toBe(
      "VIEW_INVOICE",
    );
    expect(
      primaryAction({ ...base, status: "COMPLETED", invoiceId: "inv-1" }, "MAINTENANCE"),
    ).toBeNull();
  });

  it("locks costs after invoicing or cancelling", () => {
    expect(costsLocked({ status: "COMPLETED", invoiceId: "inv-1" })).toBe(true);
    expect(costsLocked({ status: "CANCELLED", invoiceId: null })).toBe(true);
    expect(costsLocked({ status: "COMPLETED", invoiceId: null })).toBe(false);
  });
});
