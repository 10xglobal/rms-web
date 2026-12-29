import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../domain/db";
import { refresh } from "../domain/analytics";
import { leaseBalance } from "../domain/engine";
import { buildSeed } from "../seed/build";

const TODAY = "2026-12-02";

describe("seed data", () => {
  let db: Db;
  beforeAll(() => {
    db = buildSeed(TODAY);
  });

  it("flags hasAgreement from the uploaded agreements (QA-07)", () => {
    const copy = structuredClone(db);
    refresh(copy, TODAY);
    expect(copy.leases.every((l) => l.hasAgreement)).toBe(true);
    copy.agreements = copy.agreements.filter((a) => a.leaseId !== copy.leases[0].id);
    refresh(copy, TODAY);
    expect(copy.leases[0].hasAgreement).toBe(false);
  });

  it("has no settlement for a lease whose move-out inspection is still in progress", () => {
    const open = db.inspections.filter((i) => i.type === "MOVE_OUT" && i.status === "IN_PROGRESS");
    expect(open.length).toBeGreaterThan(0);
    for (const inspection of open) {
      expect(db.settlements.some((x) => x.leaseId === inspection.leaseId)).toBe(false);
    }
  });

  it("leaves the demo tenant's move-in waiting on their signature", () => {
    const user = db.users.find((u) => u.email === "tenant@rms.lk");
    const lease = db.leases.find((l) => l.tenantId === user?.tenantId);
    const inspection = db.inspections.find((i) => i.leaseId === lease?.id && i.type === "MOVE_IN");
    expect(inspection?.status).toBe("COMPLETED");
    const signers = db.signatures
      .filter((x) => x.subjectType === "INSPECTION" && x.subjectId === inspection?.id)
      .map((x) => x.signerType);
    expect(signers).toEqual(["MANAGER"]);
  });

  it("gives tenant2 overdue rent, penalties and a settlement waiting on their signature", () => {
    const user = db.users.find((u) => u.email === "tenant2@rms.lk");
    expect(user?.role).toBe("TENANT");
    const lease = db.leases.find((l) => l.tenantId === user?.tenantId);
    expect(lease?.status).toBe("MOVE_OUT");
    expect(db.invoices.some((i) => i.leaseId === lease?.id && i.status === "OVERDUE")).toBe(true);
    expect(db.penalties.some((p) => p.leaseId === lease?.id && p.status === "ACCRUED")).toBe(true);
    const settlement = db.settlements.find((s) => s.leaseId === lease?.id);
    expect(settlement?.status).toBe("DRAFT");
    const signers = db.signatures
      .filter((x) => x.subjectType === "SETTLEMENT" && x.subjectId === settlement?.id)
      .map((x) => x.signerType);
    expect(signers).toEqual(["MANAGER"]);
  });

  it("has one property, 40 units and 32 tenants", () => {
    expect(db.properties).toHaveLength(1);
    expect(db.units).toHaveLength(40);
    expect(db.tenants).toHaveLength(32);
  });

  it("mixes occupied, vacant and maintenance units", () => {
    const counts = new Map<string, number>();
    for (const u of db.units) counts.set(u.status, (counts.get(u.status) ?? 0) + 1);
    expect(counts.get("OCCUPIED")).toBeGreaterThan(20);
    expect(counts.get("VACANT")).toBeGreaterThan(0);
    expect(counts.get("MAINTENANCE")).toBeGreaterThan(0);
  });

  it("has leases expiring in 30, 60 and 90 days", () => {
    const live = db.leases.filter((l) => l.status === "ACTIVE");
    const within = (min: number, max: number) =>
      live.filter((l) => l.daysToExpiry > min && l.daysToExpiry <= max).length;
    expect(within(-1, 30)).toBeGreaterThan(0);
    expect(within(30, 60)).toBeGreaterThan(0);
    expect(within(60, 90)).toBeGreaterThan(0);
  });

  it("covers 12 months of invoices and payments", () => {
    const months = new Set(db.invoices.filter((i) => i.type === "RENT").map((i) => i.period));
    expect(months.size).toBeGreaterThanOrEqual(12);
    expect(db.payments.length).toBeGreaterThan(100);
  });

  it("has overdue invoices with penalties", () => {
    expect(db.invoices.some((i) => i.status === "OVERDUE")).toBe(true);
    expect(db.penalties.length).toBeGreaterThan(0);
  });

  it("has maintenance jobs, expenses, inventory, inspections and settlements", () => {
    expect(db.jobs.length).toBeGreaterThan(0);
    expect(db.expenses.length).toBeGreaterThan(0);
    for (const unit of db.units) {
      expect(db.inventory.some((i) => i.unitId === unit.id)).toBe(true);
    }
    expect(db.inspections.length).toBeGreaterThan(0);
    expect(db.settlements.length).toBeGreaterThan(0);
  });

  it("uses well formed ISO timestamps", () => {
    const stamps = [
      ...db.payments.map((p) => p.paidAt),
      ...db.ledger.map((e) => e.createdAt),
      ...db.notifications.map((n) => n.createdAt),
    ];
    expect(stamps.every((s) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:30$/.test(s))).toBe(true);
  });

  it("keeps money as integer cents everywhere", () => {
    const amounts = [
      ...db.invoices.flatMap((i) => [i.amountCents, i.paidCents, i.balanceCents]),
      ...db.payments.map((p) => p.amountCents),
      ...db.penalties.map((p) => p.amountCents),
      ...db.ledger.flatMap((e) => [e.debitCents, e.creditCents, e.balanceAfterCents]),
    ];
    expect(amounts.every((n) => Number.isInteger(n))).toBe(true);
  });

  it("applied the annual 10 percent rent increase on anniversaries", () => {
    expect(db.revisions.length).toBeGreaterThan(0);
    for (const r of db.revisions) {
      expect(r.newRentCents).toBe(
        r.oldRentCents + Math.round((r.oldRentCents * r.rateBps) / 10_000),
      );
    }
  });

  it("has an active lease whose revision is due within 30 days and not yet applied", () => {
    const due = db.leases.filter(
      (l) =>
        l.status === "ACTIVE" &&
        l.nextRevisionDate > TODAY &&
        l.nextRevisionDate <= "2027-01-01" &&
        l.nextRevisionDate <= l.endDate,
    );
    expect(due.length).toBeGreaterThan(0);
  });

  it("ledger balance matches the amounts the tenant still owes", () => {
    for (const lease of db.leases.filter((l) => l.status === "ACTIVE")) {
      const balance = leaseBalance(db, lease.id);
      const last = [...db.ledger].reverse().find((e) => e.leaseId === lease.id);
      expect(balance.ledgerBalanceCents).toBe(last?.balanceAfterCents ?? 0);
    }
  });

  it("settlements follow deposit - rent - penalties - maintenance - damages", () => {
    for (const s of db.settlements) {
      expect(s.refundCents).toBe(
        s.depositCents -
          s.outstandingRentCents -
          s.penaltiesCents -
          s.maintenanceCents -
          s.damagesCents,
      );
    }
  });
});
