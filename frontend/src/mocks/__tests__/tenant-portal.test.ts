import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import type {
  Invoice,
  Lease,
  LoginResponse,
  MaintenanceJob,
  NotificationPreferences,
  Paginated,
  PaymentInfo,
  Tenant,
} from "@/lib/api/types";
import { handlers } from "../server/handlers";
import { notify } from "../domain/db";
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
  const json = response.headers.get("content-type")?.includes("json") && text;
  return { status: response.status, body: (json ? JSON.parse(text) : text) as T };
}

async function login(email: string): Promise<string> {
  const { body } = await call<LoginResponse>("/auth/login", {
    method: "POST",
    body: { email, password: "secret123" },
  });
  return body.accessToken;
}

function image(): FormData {
  const form = new FormData();
  form.append(
    "file",
    new File([new Uint8Array([137, 80, 78, 71])], "leak.png", { type: "image/png" }),
  );
  return form;
}

describe("tenant self service", () => {
  it("shows every role the bank details but only tenants their own profile", async () => {
    const tenant = await login("tenant@rms.lk");
    const manager = await login("manager@rms.lk");
    const info = await call<PaymentInfo>("/property/payment-info", { token: tenant });
    expect(info.status).toBe(200);
    expect(info.body.bank?.accountNumber).toBeTruthy();
    expect((await call("/property/payment-info", { token: manager })).status).toBe(200);
    expect((await call("/me/tenant", { token: manager })).status).toBe(403);
    expect((await call("/properties", { token: tenant })).status).toBe(403);
    const me = await call<Tenant>("/me/tenant", { token: tenant });
    expect(me.status).toBe(200);
  });

  it("lets a tenant change contact details and nothing else", async () => {
    const token = await login("tenant@rms.lk");
    const before = (await call<Tenant>("/me/tenant", { token })).body;
    const patched = await call<Tenant>("/me/tenant", {
      method: "PATCH",
      token,
      body: { whatsapp: "+94771234567", fullName: "Someone Else" },
    });
    expect(patched.status).toBe(200);
    expect(patched.body.whatsapp).toBe("+94771234567");
    expect(patched.body.fullName).toBe(before.fullName);
    const bad = await call("/me/tenant", { method: "PATCH", token, body: { email: "nope" } });
    expect(bad.status).toBe(422);
  });

  it("stores notification preferences and skips switched off channels", async () => {
    const token = await login("tenant@rms.lk");
    const defaults = await call<NotificationPreferences>("/me/notification-preferences", {
      token,
    });
    expect(defaults.body).toEqual({ email: true, sms: true, whatsapp: true });
    const saved = await call<NotificationPreferences>("/me/notification-preferences", {
      method: "PUT",
      token,
      body: { email: true, sms: false, whatsapp: true },
    });
    expect(saved.body.sms).toBe(false);

    const db = getDb();
    const tenant = (await call<Tenant>("/me/tenant", { token })).body;
    const event = db.templates.find(
      (t) =>
        t.channel === "SMS" &&
        t.active &&
        db.templates.some((o) => o.event === t.event && o.channel === "EMAIL" && o.active),
    )?.event;
    expect(event).toBeTruthy();
    const send = (channel: "SMS" | "EMAIL") =>
      notify(db, {
        event: event ?? "PAYMENT_REMINDER",
        channel,
        tenant,
        vars: {},
        date: "2099-01-01",
        force: false,
      });
    db.notifyFrom = "2000-01-01";
    expect(send("SMS")).toBeNull();
    expect(send("EMAIL")).not.toBeNull();
    expect(
      (await call("/me/notification-preferences", { token: await login("manager@rms.lk") })).status,
    ).toBe(403);
  });

  it("blocks another tenant's invoice and lists only its own", async () => {
    const token = await login("tenant@rms.lk");
    const admin = await login("admin@rms.lk");
    const own = await call<Paginated<Invoice>>("/invoices?pageSize=500", { token });
    const ownTenantIds = new Set(own.body.items.map((i) => i.tenantId));
    expect(ownTenantIds.size).toBe(1);
    const all = await call<Paginated<Invoice>>("/invoices?pageSize=500", { token: admin });
    const other = all.body.items.find((i) => !ownTenantIds.has(i.tenantId));
    expect(other).toBeTruthy();
    expect((await call(`/invoices/${other?.id}`, { token })).status).toBe(403);
    expect((await call(`/invoices/${other?.id}/pdf`, { token })).status).toBe(403);
  });

  it("lets a tenant attach photos only to a request they raised", async () => {
    const token = await login("tenant@rms.lk");
    const admin = await login("admin@rms.lk");
    const leases = await call<Paginated<Lease>>("/leases", { token });
    const lease = leases.body.items.find((l) => l.status === "ACTIVE") ?? leases.body.items[0];
    const job = await call<MaintenanceJob>("/maintenance-jobs", {
      method: "POST",
      token,
      body: {
        unitId: lease?.unitId,
        title: "Tap leaks",
        description: "Kitchen tap",
        priority: "LOW",
      },
    });
    expect(job.status).toBe(201);
    expect(
      (
        await call(`/maintenance-jobs/${job.body.id}/photos`, {
          method: "POST",
          token,
          body: image(),
        })
      ).status,
    ).toBe(201);

    const staffJob = await call<MaintenanceJob>("/maintenance-jobs", {
      method: "POST",
      token: admin,
      body: { unitId: lease?.unitId, title: "Paint", description: "Hall", priority: "LOW" },
    });
    expect(
      (
        await call(`/maintenance-jobs/${staffJob.body.id}/photos`, {
          method: "POST",
          token,
          body: image(),
        })
      ).status,
    ).toBe(403);
  });
});
