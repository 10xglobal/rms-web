import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import type {
  Expense,
  ExpenseCategory,
  FileRef,
  InvoiceDetail,
  LoginResponse,
  MaintenanceJob,
  MaintenanceJobDetail,
  MaintenanceStaff,
  Paginated,
} from "@/lib/api/types";
import { handlers } from "../server/handlers";
import { getDb } from "../seed";

const server = setupServer(...handlers);
const BASE = "http://localhost/api/v1";

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());

async function call<T>(
  path: string,
  init: { method?: string; token?: string; body?: unknown | FormData } = {},
): Promise<{ status: number; body: T }> {
  const isForm = init.body instanceof FormData;
  const response = await fetch(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      ...(init.body && !isForm ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? (isForm ? (init.body as FormData) : JSON.stringify(init.body)) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
}

async function login(email: string): Promise<string> {
  const { body } = await call<LoginResponse>("/auth/login", {
    method: "POST",
    body: { email, password: "secret123" },
  });
  return body.accessToken;
}

function photo(name = "leak.jpg"): FormData {
  const form = new FormData();
  form.append("file", new File([new Uint8Array([1, 2, 3])], name, { type: "image/jpeg" }));
  return form;
}

describe("maintenance jobs", () => {
  it("lists active maintenance staff for managers only", async () => {
    const manager = await login("manager@rms.lk");
    const staff = await call<MaintenanceStaff[]>("/maintenance-staff", { token: manager });
    expect(staff.status).toBe(200);
    expect(staff.body.length).toBeGreaterThan(0);
    expect(Object.keys(staff.body[0]).sort()).toEqual(["id", "name"]);
    const accountant = await login("accountant@rms.lk");
    expect((await call("/maintenance-staff", { token: accountant })).status).toBe(403);
  });

  it("attaches photos to a job the assigned worker can see", async () => {
    const worker = await login("maintenance@rms.lk");
    const mine = await call<Paginated<MaintenanceJob>>("/maintenance-jobs", { token: worker });
    const job = mine.body.items.find((j) => j.status !== "CANCELLED");
    expect(job).toBeDefined();
    const added = await call<FileRef>(`/maintenance-jobs/${job?.id}/photos`, {
      method: "POST",
      token: worker,
      body: photo(),
    });
    expect(added.status).toBe(201);
    const detail = await call<MaintenanceJobDetail>(`/maintenance-jobs/${job?.id}`, {
      token: worker,
    });
    expect(detail.body.photos.map((p) => p.id)).toContain(added.body.id);
  });

  it("rejects non images and photos on jobs that are not the worker's", async () => {
    const worker = await login("maintenance@rms.lk");
    const mine = await call<Paginated<MaintenanceJob>>("/maintenance-jobs", { token: worker });
    const job = mine.body.items.find((j) => j.status !== "CANCELLED");
    const notImage = new FormData();
    notImage.append("file", new File(["hello"], "notes.txt", { type: "text/plain" }));
    const bad = await call(`/maintenance-jobs/${job?.id}/photos`, {
      method: "POST",
      token: worker,
      body: notImage,
    });
    expect(bad.status).toBe(422);
    const other = getDb().jobs.find((j) => j.assignedToId !== mine.body.items[0]?.assignedToId);
    const denied = await call(`/maintenance-jobs/${other?.id}/photos`, {
      method: "POST",
      token: worker,
      body: photo(),
    });
    expect(denied.status).toBe(403);
  });

  it("snapshots the cost lines onto a maintenance invoice", async () => {
    const db = getDb();
    const job = db.jobs.find((j) => j.invoiceId !== null);
    expect(job).toBeDefined();
    const admin = await login("admin@rms.lk");
    const invoice = await call<InvoiceDetail>(`/invoices/${job?.invoiceId}`, { token: admin });
    expect(invoice.body.type).toBe("MAINTENANCE");
    expect(invoice.body.lineItems.length).toBeGreaterThan(0);
    expect(invoice.body.lineItems.reduce((sum, l) => sum + l.totalCents, 0)).toBe(
      invoice.body.amountCents,
    );
    const rent = db.invoices.find((i) => i.type === "RENT");
    const rentDetail = await call<InvoiceDetail>(`/invoices/${rent?.id}`, { token: admin });
    expect(rentDetail.body.lineItems).toEqual([]);
  });

  it("generates an invoice with line items for a completed chargeable job", async () => {
    const unit = getDb().units.find((u) => u.currentLeaseId);
    expect(unit).toBeDefined();
    const admin = await login("admin@rms.lk");
    const made = await call<MaintenanceJob>("/maintenance-jobs", {
      method: "POST",
      token: admin,
      body: {
        unitId: unit?.id,
        title: "Leaking tap",
        description: "Kitchen tap drips",
        priority: "MEDIUM",
        chargeableToTenant: true,
      },
    });
    expect(made.status).toBe(201);
    const job = made.body;
    const done = await call<MaintenanceJob>(`/maintenance-jobs/${job.id}/complete`, {
      method: "POST",
      token: admin,
    });
    expect(done.body.invoiceId).toBeNull();
    const early = await call(`/maintenance-jobs/${job.id}/invoice`, {
      method: "POST",
      token: admin,
    });
    expect(early.status).toBe(409);
    await call(`/maintenance-jobs/${job.id}/cost-lines`, {
      method: "POST",
      token: admin,
      body: { type: "LABOUR", description: "Plumber", quantity: 1.5, unitCostCents: 250_000 },
    });
    await call(`/maintenance-jobs/${job.id}/cost-lines`, {
      method: "POST",
      token: admin,
      body: { type: "MATERIAL", description: "Washer set", quantity: 2, unitCostCents: 45_050 },
    });
    const invoice = await call<InvoiceDetail>(`/maintenance-jobs/${job.id}/invoice`, {
      method: "POST",
      token: admin,
    });
    expect(invoice.status).toBe(201);
    const detail = await call<InvoiceDetail>(`/invoices/${invoice.body.id}`, { token: admin });
    expect(detail.body.lineItems.map((l) => [l.type, l.totalCents])).toEqual([
      ["LABOUR", 375_000],
      ["MATERIAL", 90_100],
    ]);
    expect(detail.body.amountCents).toBe(465_100);
    // Costs are locked once the invoice exists.
    const locked = await call(`/maintenance-jobs/${job.id}/cost-lines`, {
      method: "POST",
      token: admin,
      body: { type: "LABOUR", description: "Late", quantity: 1, unitCostCents: 100 },
    });
    expect(locked.status).toBe(409);
  });
});

describe("expense categories", () => {
  it("seeds the agreed categories", async () => {
    const admin = await login("admin@rms.lk");
    const list = await call<ExpenseCategory[]>("/expense-categories", { token: admin });
    const names = list.body.map((c) => c.name);
    for (const name of [
      "Common Area Maintenance",
      "Taxes",
      "Salaries",
      "Utilities",
      "Security",
      "Cleaning",
      "Other",
    ]) {
      expect(names).toContain(name);
    }
  });

  it("renames a category and keeps the expenses in step", async () => {
    const accountant = await login("accountant@rms.lk");
    const created = await call<ExpenseCategory>("/expense-categories", {
      method: "POST",
      token: accountant,
      body: { name: "Gardening", recurringDefault: false },
    });
    expect(created.status).toBe(201);
    const expense = await call<Expense>("/expenses", {
      method: "POST",
      token: accountant,
      body: {
        categoryId: created.body.id,
        amountCents: 150_000,
        date: "2026-12-01",
        vendor: "Green Thumb",
        description: "Lawn",
        recurring: false,
      },
    });
    expect(expense.status).toBe(201);
    const renamed = await call<ExpenseCategory>(`/expense-categories/${created.body.id}`, {
      method: "PATCH",
      token: accountant,
      body: { name: "Landscaping", recurringDefault: true },
    });
    expect(renamed.body).toMatchObject({ name: "Landscaping", recurringDefault: true });
    const after = await call<Expense>(`/expenses/${expense.body.id}`, { token: accountant });
    expect(after.body.categoryName).toBe("Landscaping");
    const clash = await call(`/expense-categories/${created.body.id}`, {
      method: "PATCH",
      token: accountant,
      body: { name: "salaries" },
    });
    expect(clash.status).toBe(409);
  });

  it("deletes only unused categories", async () => {
    const accountant = await login("accountant@rms.lk");
    const used = getDb().expenseCategories.find((c) => c.name === "Salaries");
    const blocked = await call(`/expense-categories/${used?.id}`, {
      method: "DELETE",
      token: accountant,
    });
    expect(blocked.status).toBe(409);
    const fresh = await call<ExpenseCategory>("/expense-categories", {
      method: "POST",
      token: accountant,
      body: { name: "Pest control", recurringDefault: false },
    });
    const removed = await call(`/expense-categories/${fresh.body.id}`, {
      method: "DELETE",
      token: accountant,
    });
    expect(removed.status).toBe(204);
    const manager = await login("manager@rms.lk");
    expect(
      (await call(`/expense-categories/${used?.id}`, { method: "DELETE", token: manager })).status,
    ).toBe(403);
  });
});
