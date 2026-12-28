import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ROLES, type Role } from "@/lib/api/types";
import { NAV_ITEMS, type NavItem } from "../navigation";

/**
 * Compares the menu and route guard (`NAV_ITEMS`) with the Roles column of docs/api-contract.md.
 * Every page is tied to the GET endpoint that feeds it. Two rules apply to all 5 roles:
 *  1. A page never opens for a role whose endpoint answers 403 (a screen that can only fail).
 *  2. A role the endpoint allows gets the page, unless the gap is listed in GAPS with a reason.
 * A new mismatch in either direction fails the test.
 */

const DOC = fileURLToPath(new URL("../../../../../docs/api-contract.md", import.meta.url));
const CODES: Record<string, Role> = {
  SA: "SUPER_ADMIN",
  MG: "MANAGER",
  AC: "ACCOUNTANT",
  MT: "MAINTENANCE",
  TN: "TENANT",
};

function contractRoles(): Map<string, Set<Role>> {
  const map = new Map<string, Set<Role>>();
  for (const line of readFileSync(DOC, "utf8").split(/\r?\n/)) {
    const m = /^\| (GET|POST|PUT|PATCH|DELETE) \| (\S+) \| ([^|]+) \|/.exec(line);
    if (!m) continue;
    const cell = m[3].trim();
    const roles =
      cell === "ANY" || cell === "PUBLIC"
        ? new Set<Role>(ROLES)
        : new Set(cell.split(",").map((c) => CODES[c.trim()]));
    map.set(`${m[1]} ${m[2]}`, roles);
  }
  return map;
}

/** Page href to the GET endpoint(s) that feed it. A role must be allowed on all of them. */
const PAGE_API: Record<string, string[]> = {
  "/dashboard": ["GET /dashboard/summary"],
  "/units": ["GET /units"],
  "/tenants": ["GET /tenants"],
  "/leases": ["GET /leases"],
  "/billing/invoices": ["GET /invoices"],
  "/billing/payments": ["GET /payments"],
  "/billing/receipts": ["GET /receipts"],
  "/billing/ledger": ["GET /leases/{id}/ledger"],
  "/billing/rent-revisions": ["GET /rent-revisions"],
  "/penalties": ["GET /penalties"],
  "/maintenance": ["GET /maintenance-jobs"],
  "/expenses": ["GET /expenses"],
  "/inventory": ["GET /inventory-items", "GET /inspections"],
  "/settlements": ["GET /settlements"],
  "/statements": ["GET /reports/tenant-statement"],
  "/documents": ["GET /leases/{id}/agreements"],
  "/sign": ["GET /inspections", "GET /settlements"],
  "/pay-info": ["GET /property/payment-info"],
  "/reports": ["GET /reports/arrears"],
  "/notifications": ["GET /notifications"],
  "/profile": ["GET /me/tenant"],
  "/settings/users": ["GET /users"],
  "/settings/rates": ["GET /settings/billing"],
  "/settings/property": ["GET /properties"],
};

/** Roles the API allows but the app deliberately has no page for. Each one needs a reason. */
const GAPS: Record<string, Partial<Record<Role, string>>> = {
  "/units": { TENANT: "a tenant sees their unit inside My lease" },
  "/tenants": { TENANT: "a tenant edits their own contact details on Profile" },
  "/billing/rent-revisions": { TENANT: "a tenant sees their revisions inside My lease" },
  "/inventory": { TENANT: "a tenant reads and signs inspections on Sign and Documents" },
  "/settlements": { TENANT: "a tenant signs a settlement on Sign and Documents" },
  "/settings/property": { MAINTENANCE: "a technician has no use for the letterhead settings" },
  "/statements": {
    SUPER_ADMIN: "staff open statements from Reports",
    MANAGER: "staff open statements from Reports",
    ACCOUNTANT: "staff open statements from Reports",
  },
  "/documents": {
    SUPER_ADMIN: "staff open agreements from the lease",
    MANAGER: "staff open agreements from the lease",
    ACCOUNTANT: "staff open agreements from the lease",
  },
  "/sign": {
    SUPER_ADMIN: "staff sign on the inspection and settlement screens",
    MANAGER: "staff sign on the inspection and settlement screens",
    ACCOUNTANT: "staff open inspections and settlements from their own pages",
    MAINTENANCE: "technicians open inspections from Inventory and Inspections",
  },
  "/pay-info": {
    SUPER_ADMIN: "staff edit the bank details in Property Profile",
    MANAGER: "staff edit the bank details in Property Profile",
    ACCOUNTANT: "staff read the bank details in Property Profile",
    MAINTENANCE: "tenant only screen",
  },
};

/** Roles that open a page although its main endpoint refuses them, because the page shows other data for them. */
const EXTRAS: Record<string, Partial<Record<Role, string>>> = {
  "/dashboard": { TENANT: "tenants get their own home screen, fed by their own endpoints" },
};

function pages(items: NavItem[]): NavItem[] {
  return items.flatMap((i) => (i.children ? pages(i.children) : [i]));
}

const CONTRACT = contractRoles();
const PAGES = pages(NAV_ITEMS).filter((p) => p.href);

function allowedOn(href: string): Set<Role> {
  const endpoints = PAGE_API[href];
  const sets = endpoints.map((e) => {
    const roles = CONTRACT.get(e);
    if (!roles) throw new Error(`${e} is not in docs/api-contract.md`);
    return roles;
  });
  return new Set(ROLES.filter((r) => sets.every((s) => s.has(r))));
}

describe("menu and route guards against the contract Roles column", () => {
  it("knows an endpoint for every page", () => {
    expect(PAGES.map((p) => p.href).filter((h) => h && !PAGE_API[h])).toEqual([]);
  });

  it.each(PAGES.map((p) => [p.label, p] as const))(
    "%s never opens for a role the API refuses",
    (_label, page) => {
      const api = allowedOn(page.href!);
      const extras = EXTRAS[page.href!] ?? {};
      const extra = page.roles.filter((r) => !api.has(r) && !extras[r]);
      expect(extra, `${page.href} is open to roles the API answers 403 for`).toEqual([]);
    },
  );

  it.each(PAGES.map((p) => [p.label, p] as const))(
    "%s opens for every role the API allows, except listed gaps",
    (_label, page) => {
      const api = allowedOn(page.href!);
      const gaps = GAPS[page.href!] ?? {};
      const missing = [...api].filter((r) => !page.roles.includes(r) && !gaps[r]);
      expect(missing, `${page.href} is closed to roles the API allows`).toEqual([]);
      for (const role of Object.keys(gaps) as Role[]) {
        // A gap that no longer exists is stale, remove it from GAPS.
        expect(page.roles.includes(role) && api.has(role), `stale gap ${page.href} ${role}`).toBe(
          false,
        );
      }
    },
  );

  it("checks all 5 roles", () => {
    expect(ROLES).toHaveLength(5);
    for (const role of ROLES) expect(PAGES.some((p) => p.roles.includes(role))).toBe(true);
  });
});
