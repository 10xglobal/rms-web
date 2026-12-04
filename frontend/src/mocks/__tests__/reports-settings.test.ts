import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import type {
  LoginResponse,
  NotificationTemplate,
  OccupancyReport,
  Paginated,
  Property,
  ReminderSchedule,
  TemplatePreview,
} from "@/lib/api/types";
import { handlers } from "../server/handlers";
import { renderTemplate } from "../domain/db";
import { getDb } from "../seed";

const server = setupServer(...handlers);
const BASE = "http://localhost/api/v1";

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());

async function call<T>(
  path: string,
  init: { method?: string; token?: string; body?: unknown | FormData } = {},
): Promise<{ status: number; body: T; headers: Headers }> {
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
  return {
    status: response.status,
    body: (json ? JSON.parse(text) : text) as T,
    headers: response.headers,
  };
}

async function login(email: string): Promise<string> {
  const { body } = await call<LoginResponse>("/auth/login", {
    method: "POST",
    body: { email, password: "secret123" },
  });
  return body.accessToken;
}

describe("template placeholders", () => {
  it("fills snake_case placeholders from camelCase values", () => {
    expect(
      renderTemplate("Dear {{tenant_name}}, unit {{unit_no}} due {{ due_date }}", {
        tenantName: "Nimal",
        unitNo: "A-101",
        dueDate: "2026-12-05",
      }),
    ).toBe("Dear Nimal, unit A-101 due 05 Dec 2026");
  });

  it("previews an unsaved template body with sample data", async () => {
    const manager = await login("manager@rms.lk");
    const templates = await call<NotificationTemplate[]>("/notification-templates", {
      token: manager,
    });
    const template = templates.body[0];
    expect(template.variables.every((v) => !/[A-Z]/.test(v))).toBe(true);
    const preview = await call<TemplatePreview>(`/notification-templates/${template.id}/preview`, {
      method: "POST",
      token: manager,
      body: { body: "Hi {{tenant_name}}, pay {{amount}} for {{unit_no}}" },
    });
    expect(preview.body.body).not.toContain("{{");
    expect(preview.body.body.startsWith("Hi ")).toBe(true);
  });
});

describe("occupancy report", () => {
  it("counts units by status and block and exports both formats", async () => {
    const accountant = await login("accountant@rms.lk");
    const report = await call<OccupancyReport>("/reports/occupancy", { token: accountant });
    const r = report.body;
    expect(r.occupiedUnits + r.vacantUnits + r.maintenanceUnits).toBe(r.totalUnits);
    expect(r.byBlock.reduce((s, b) => s + b.totalUnits, 0)).toBe(r.totalUnits);
    expect(r.trend).toHaveLength(12);
    expect(r.trend[11].occupiedUnits).toBe(r.occupiedUnits);
    expect(r.vacant).toHaveLength(r.vacantUnits + r.maintenanceUnits);
    const pdf = await call("/reports/occupancy?format=pdf", { token: accountant });
    expect(pdf.headers.get("content-type")).toContain("pdf");
    const xlsx = await call<string>("/reports/occupancy?format=xlsx", { token: accountant });
    expect(xlsx.body).toContain("Occupancy %");
    const tenant = await login("tenant@rms.lk");
    expect((await call("/reports/occupancy", { token: tenant })).status).toBe(403);
  });
});

describe("reminder schedule", () => {
  it("is readable by an accountant but only changed by admin or manager", async () => {
    const accountant = await login("accountant@rms.lk");
    const manager = await login("manager@rms.lk");
    const current = await call<ReminderSchedule>("/settings/reminders", { token: accountant });
    expect(current.status).toBe(200);
    const next = { ...current.body, daysBeforeDue: 5, overdueEveryDays: 3, expiry60: false };
    expect(
      (await call("/settings/reminders", { method: "PUT", token: accountant, body: next })).status,
    ).toBe(403);
    const saved = await call<ReminderSchedule>("/settings/reminders", {
      method: "PUT",
      token: manager,
      body: next,
    });
    expect(saved.body).toEqual(next);
    expect(getDb().reminders.daysBeforeDue).toBe(5);
  });
});

describe("property profile", () => {
  it("updates contact details and stores an image logo only", async () => {
    const manager = await login("manager@rms.lk");
    const list = await call<Paginated<Property>>("/properties", { token: manager });
    const property = list.body.items[0];
    expect(property.logo).toBeNull();
    const patched = await call<Property>(`/properties/${property.id}`, {
      method: "PATCH",
      token: manager,
      body: { contactEmail: "hello@lakeview.lk" },
    });
    expect(patched.body.contactEmail).toBe("hello@lakeview.lk");
    const bad = new FormData();
    bad.append("file", new File(["x"], "notes.txt", { type: "text/plain" }));
    expect(
      (await call(`/properties/${property.id}/logo`, { method: "POST", token: manager, body: bad }))
        .status,
    ).toBe(422);
    const good = new FormData();
    good.append("file", new File([new Uint8Array([1, 2])], "logo.png", { type: "image/png" }));
    const uploaded = await call<Property>(`/properties/${property.id}/logo`, {
      method: "POST",
      token: manager,
      body: good,
    });
    expect(uploaded.body.logo?.name).toBe("logo.png");
  });
});
