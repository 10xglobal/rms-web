import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import type {
  CreatePaymentResponse,
  Invoice,
  LoginResponse,
  Paginated,
  Penalty,
  PaymentDetail,
} from "@/lib/api/types";
import { handlers } from "../server/handlers";
import { getDb } from "../seed";

const server = setupServer(...handlers);
const BASE = "http://localhost/api/v1";

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());

async function call<T>(
  path: string,
  init: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; body: T }> {
  const response = await fetch(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
}

async function login(email: string): Promise<string> {
  const { status, body } = await call<LoginResponse>("/auth/login", {
    method: "POST",
    body: { email, password: "secret123" },
  });
  expect(status).toBe(200);
  return body.accessToken;
}

describe("auth and roles", () => {
  it("rejects bad credentials and missing tokens", async () => {
    const bad = await call("/auth/login", {
      method: "POST",
      body: { email: "admin@rms.lk", password: "x" },
    });
    expect(bad.status).toBe(401);
    const anon = await call("/units");
    expect(anon.status).toBe(401);
  });

  it("enforces the role matrix", async () => {
    const accountant = await login("accountant@rms.lk");
    expect((await call("/users", { token: accountant })).status).toBe(403);
    expect((await call("/invoices", { token: accountant })).status).toBe(200);
    const manager = await login("manager@rms.lk");
    expect((await call("/payments", { method: "POST", token: manager, body: {} })).status).toBe(
      403,
    );
  });

  it("scopes a tenant to their own records", async () => {
    const token = await login("tenant@rms.lk");
    const own = getDb().users.find((u) => u.email === "tenant@rms.lk")?.tenantId;
    const invoices = await call<Paginated<Invoice>>("/invoices?pageSize=500", { token });
    expect(invoices.status).toBe(200);
    expect(invoices.body.items.length).toBeGreaterThan(0);
    expect(invoices.body.items.every((i) => i.tenantId === own)).toBe(true);
    const other = getDb().invoices.find((i) => i.tenantId !== own);
    expect((await call(`/invoices/${other?.id}`, { token })).status).toBe(403);
    expect((await call("/users", { token })).status).toBe(403);
  });
});

describe("lists", () => {
  it("paginates and sorts", async () => {
    const token = await login("admin@rms.lk");
    const page = await call<Paginated<{ unitNo: string }>>(
      "/units?page=2&pageSize=15&sort=unitNo",
      { token },
    );
    expect(page.body.total).toBe(40);
    expect(page.body.items).toHaveLength(15);
    expect(page.body.totalPages).toBe(3);
    const sorted = [...page.body.items].map((u) => u.unitNo).sort();
    expect(page.body.items.map((u) => u.unitNo)).toEqual(sorted);
  });

  it("returns field errors for invalid bodies", async () => {
    const token = await login("admin@rms.lk");
    const result = await call<{ code: string; errors: Record<string, string[]> }>("/tenants", {
      method: "POST",
      token,
      body: { fullName: "A" },
    });
    expect(result.status).toBe(422);
    expect(result.body.errors.fullName).toBeDefined();
  });
});

describe("billing rules over HTTP", () => {
  it("allocates a payment to penalties, then rent, oldest first, and issues a receipt", async () => {
    const token = await login("accountant@rms.lk");
    const db = getDb();
    const lease = db.leases.find(
      (l) =>
        l.status === "ACTIVE" &&
        db.penalties.some(
          (p) => p.leaseId === l.id && p.status !== "PAID" && p.status !== "WAIVED",
        ) &&
        db.invoices.some((i) => i.leaseId === l.id && i.balanceCents > 0 && i.type === "RENT"),
    );
    expect(lease).toBeDefined();
    const duePenalty = db.penalties
      .filter((p) => p.leaseId === lease?.id && p.status !== "PAID" && p.status !== "WAIVED")
      .reduce((s, p) => s + p.amountCents - p.paidCents, 0);

    const paid = await call<CreatePaymentResponse>("/payments", {
      method: "POST",
      token,
      body: {
        leaseId: lease?.id,
        amountCents: duePenalty + 12_345,
        method: "BANK_TRANSFER",
        reference: "TEST-1",
        allocationMode: "AUTO",
      },
    });
    expect(paid.status).toBe(201);
    const allocations = paid.body.payment.allocations;
    const penaltyTotal = allocations
      .filter((a) => a.targetType === "PENALTY")
      .reduce((s, a) => s + a.amountCents, 0);
    const invoiceTotal = allocations
      .filter((a) => a.targetType === "INVOICE")
      .reduce((s, a) => s + a.amountCents, 0);
    expect(penaltyTotal).toBe(duePenalty);
    expect(invoiceTotal).toBe(12_345);
    expect(paid.body.receipt.number).toMatch(/^RCT-\d{4}-\d{6}$/);

    const detail = await call<PaymentDetail>(`/payments/${paid.body.payment.id}`, { token });
    expect(detail.body.allocations).toHaveLength(allocations.length);
  });

  it("generates monthly invoices idempotently", async () => {
    const token = await login("accountant@rms.lk");
    const period = "2027-03";
    const first = await call<{ created: number; skipped: number }>("/invoices/generate", {
      method: "POST",
      token,
      body: { period },
    });
    const second = await call<{ created: number; skipped: number }>("/invoices/generate", {
      method: "POST",
      token,
      body: { period },
    });
    expect(first.body.created).toBeGreaterThan(0);
    expect(second.body.created).toBe(0);
    expect(second.body.skipped).toBe(first.body.created);
  });

  it("lets only the super admin waive a penalty", async () => {
    const db = getDb();
    const penalty = db.penalties.find((p) => p.status === "ACCRUED");
    expect(penalty).toBeDefined();
    const accountant = await login("accountant@rms.lk");
    const denied = await call(`/penalties/${penalty?.id}/waive`, {
      method: "POST",
      token: accountant,
      body: { reason: "Goodwill" },
    });
    expect(denied.status).toBe(403);
    const admin = await login("admin@rms.lk");
    const waived = await call<Penalty>(`/penalties/${penalty?.id}/waive`, {
      method: "POST",
      token: admin,
      body: { reason: "Goodwill" },
    });
    expect(waived.status).toBe(200);
    expect(waived.body.status).toBe("WAIVED");
    const logs = await call<Paginated<{ action: string }>>("/audit-logs?action=WAIVE", {
      token: admin,
    });
    expect(logs.body.total).toBeGreaterThan(0);
  });
});
