import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import type {
  FileRef,
  InspectionComparison,
  InspectionDetail,
  InventoryItem,
  Lease,
  LoginResponse,
  Paginated,
  SettlementDetail,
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

const sig = (signerType: "TENANT" | "MANAGER", name: string) => ({
  signerType,
  signerName: name,
  imageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
});

describe("inventory photos", () => {
  it("attaches an image to an item and rejects other files", async () => {
    const admin = await login("admin@rms.lk");
    const items = await call<Paginated<InventoryItem>>("/inventory-items", { token: admin });
    const item = items.body.items[0];
    expect(item.photos).toEqual([]);
    const form = new FormData();
    form.append("file", new File([new Uint8Array([1, 2, 3])], "sofa.jpg", { type: "image/jpeg" }));
    const added = await call<FileRef>(`/inventory-items/${item.id}/photos`, {
      method: "POST",
      token: admin,
      body: form,
    });
    expect(added.status).toBe(201);
    const text = new FormData();
    text.append("file", new File(["hi"], "notes.txt", { type: "text/plain" }));
    const bad = await call(`/inventory-items/${item.id}/photos`, {
      method: "POST",
      token: admin,
      body: text,
    });
    expect(bad.status).toBe(422);
    const after = await call<Paginated<InventoryItem>>(`/inventory-items?unitId=${item.unitId}`, {
      token: admin,
    });
    expect(after.body.items.find((i) => i.id === item.id)?.photos).toHaveLength(1);
    const accountant = await login("accountant@rms.lk");
    const form2 = new FormData();
    form2.append("file", new File([new Uint8Array([1])], "x.jpg", { type: "image/jpeg" }));
    expect(
      (
        await call(`/inventory-items/${item.id}/photos`, {
          method: "POST",
          token: accountant,
          body: form2,
        })
      ).status,
    ).toBe(403);
  });
});

describe("move-out inspection and settlement", () => {
  async function startMoveOut(admin: string, depositAdjust?: number) {
    const db = getDb();
    const lease = db.leases.find(
      (l) =>
        l.status === "ACTIVE" &&
        !db.inspections.some((i) => i.leaseId === l.id && i.status !== "SIGNED") &&
        !db.settlements.some((s) => s.leaseId === l.id),
    );
    expect(lease).toBeDefined();
    if (depositAdjust !== undefined && lease) lease.depositCents = depositAdjust;
    const started = await call<Lease>(`/leases/${lease?.id}/terminate`, {
      method: "POST",
      token: admin,
      body: { moveOutDate: "2026-12-03", reason: "Test" },
    });
    expect(started.status).toBe(200);
    return lease as Lease;
  }

  async function inspect(admin: string, leaseId: string) {
    const created = await call<InspectionDetail>("/inspections", {
      method: "POST",
      token: admin,
      body: { leaseId, type: "MOVE_OUT", date: "2026-12-03" },
    });
    expect(created.status).toBe(201);
    const lines = created.body.lines;
    // One damaged, one missing.
    const damaged = await call(`/inspections/${created.body.id}/lines/${lines[0].id}`, {
      method: "PATCH",
      token: admin,
      body: { condition: "DAMAGED" },
    });
    expect(damaged.status).toBe(200);
    const missing = await call(`/inspections/${created.body.id}/lines/${lines[1].id}`, {
      method: "PATCH",
      token: admin,
      body: { condition: "MISSING" },
    });
    expect(missing.status).toBe(200);
    await call(`/inspections/${created.body.id}/complete`, { method: "POST", token: admin });
    const tenant = await call(`/inspections/${created.body.id}/signatures`, {
      method: "POST",
      token: admin,
      body: sig("TENANT", "Tenant"),
    });
    expect(tenant.status).toBe(201);
    await call(`/inspections/${created.body.id}/signatures`, {
      method: "POST",
      token: admin,
      body: sig("MANAGER", "Manager"),
    });
    return created.body;
  }

  it("charges damaged and missing items and settles a refund", async () => {
    const admin = await login("admin@rms.lk");
    const lease = await startMoveOut(admin, 100_000_000);
    const inspection = await inspect(admin, lease.id);
    const compare = await call<InspectionComparison>(`/inspections/${inspection.id}/compare`, {
      token: admin,
    });
    const damages = compare.body.lines.reduce((n, l) => n + l.appliedDeductionCents, 0);
    expect(damages).toBeGreaterThan(0);
    expect(compare.body.totalAppliedCents).toBe(damages);

    const settlement = await call<SettlementDetail>(`/settlements/${lease.id}`, {
      method: "POST",
      token: admin,
    });
    expect(settlement.status).toBe(200);
    expect(settlement.body.damagesCents).toBe(damages);
    expect(settlement.body.refundCents).toBe(
      settlement.body.depositCents -
        settlement.body.outstandingRentCents -
        settlement.body.penaltiesCents -
        settlement.body.maintenanceCents -
        settlement.body.damagesCents,
    );
    expect(settlement.body.refundCents).toBeGreaterThan(0);

    // Cannot approve before both signatures.
    const early = await call(`/settlements/${settlement.body.id}/approve`, {
      method: "POST",
      token: admin,
    });
    expect(early.status).toBe(409);
    await call(`/settlements/${settlement.body.id}/signatures`, {
      method: "POST",
      token: admin,
      body: sig("TENANT", "Tenant"),
    });
    await call(`/settlements/${settlement.body.id}/signatures`, {
      method: "POST",
      token: admin,
      body: sig("MANAGER", "Manager"),
    });
    const approved = await call<SettlementDetail>(`/settlements/${settlement.body.id}/approve`, {
      method: "POST",
      token: admin,
    });
    expect(approved.body.status).toBe("APPROVED");
    const done = await call<SettlementDetail>(`/settlements/${settlement.body.id}/complete`, {
      method: "POST",
      token: admin,
    });
    expect(done.body.status).toBe("COMPLETED");
    const db = getDb();
    expect(db.leases.find((l) => l.id === lease.id)?.status).toBe("CLOSED");
    expect(db.units.find((u) => u.id === lease.unitId)?.status).toBe("VACANT");
    // Completing twice never posts twice.
    const again = await call(`/settlements/${settlement.body.id}/complete`, {
      method: "POST",
      token: admin,
    });
    expect(again.status).toBe(409);
  });

  it("reports a balance due when the deposit does not cover the charges", async () => {
    const admin = await login("admin@rms.lk");
    const lease = await startMoveOut(admin, 100);
    const inspection = await inspect(admin, lease.id);
    expect(inspection.id).toBeTruthy();
    const settlement = await call<SettlementDetail>(`/settlements/${lease.id}`, {
      method: "POST",
      token: admin,
    });
    expect(settlement.body.refundCents).toBeLessThan(0);
    expect(settlement.body.refundCents).toBe(
      100 -
        settlement.body.outstandingRentCents -
        settlement.body.penaltiesCents -
        settlement.body.maintenanceCents -
        settlement.body.damagesCents,
    );
  });

  it("starts the move-out checklist from what the move-in found", async () => {
    const admin = await login("admin@rms.lk");
    const db = getDb();
    const moveIn = db.inspections.find(
      (i) =>
        i.type === "MOVE_IN" &&
        db.leases.find((l) => l.id === i.leaseId)?.status === "ACTIVE" &&
        !db.settlements.some((s) => s.leaseId === i.leaseId) &&
        !db.inspections.some((o) => o.leaseId === i.leaseId && o.type === "MOVE_OUT"),
    );
    expect(moveIn).toBeDefined();
    const line = db.inspectionLines.find((l) => l.inspectionId === moveIn?.id);
    if (line) {
      line.quantityFound = Math.max(1, line.quantityFound);
      line.condition = "FAIR";
    }
    await call(`/leases/${moveIn?.leaseId}/terminate`, {
      method: "POST",
      token: admin,
      body: { moveOutDate: "2026-12-03", reason: "Test" },
    });
    const created = await call<InspectionDetail>("/inspections", {
      method: "POST",
      token: admin,
      body: { leaseId: moveIn?.leaseId, type: "MOVE_OUT", date: "2026-12-03" },
    });
    const first = created.body.lines.find((l) => l.itemId === line?.itemId);
    expect(first?.condition).toBe("FAIR");
    expect(first?.replacementCostCents).toBeGreaterThan(0);
  });

  it("lets a tenant sign as the tenant only", async () => {
    const admin = await login("admin@rms.lk");
    const tenantToken = await login("tenant@rms.lk");
    const db = getDb();
    const tenantUser = db.users.find((u) => u.email === "tenant@rms.lk");
    const lease = db.leases.find((l) => l.tenantId === tenantUser?.tenantId);
    expect(lease).toBeDefined();
    if (!lease) return;
    const created = await call<InspectionDetail>("/inspections", {
      method: "POST",
      token: admin,
      body: { leaseId: lease.id, type: "MOVE_IN", date: "2026-12-03" },
    });
    await call(`/inspections/${created.body.id}/complete`, { method: "POST", token: admin });
    const asManager = await call(`/inspections/${created.body.id}/signatures`, {
      method: "POST",
      token: tenantToken,
      body: sig("MANAGER", "Nope"),
    });
    expect(asManager.status).toBe(403);
    const asTenant = await call(`/inspections/${created.body.id}/signatures`, {
      method: "POST",
      token: tenantToken,
      body: sig("TENANT", "Me"),
    });
    expect(asTenant.status).toBe(201);
    const write = await call(`/inspections/${created.body.id}/complete`, {
      method: "POST",
      token: tenantToken,
    });
    expect(write.status).toBe(403);
  });
});
