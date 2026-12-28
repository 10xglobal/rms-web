import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/api/types";
import {
  MOBILE_TABS,
  canAccessPath,
  mobileTabsForRole,
  moreItemsForRole,
  navForRole,
} from "../navigation";

const ROLES = Object.keys(MOBILE_TABS) as Role[];

describe("mobile navigation", () => {
  it.each(ROLES)("%s gets Home plus 3 tabs, every tab openable by the role", (role) => {
    const tabs = mobileTabsForRole(role);
    expect(tabs).toHaveLength(4);
    expect(tabs[0]?.href).toBe("/dashboard");
    expect(new Set(tabs.map((t) => t.href)).size).toBe(4);
    for (const tab of tabs) expect(canAccessPath(role, tab.href)).toBe(true);
  });

  it.each(ROLES)("%s can reach every permitted page from tabs or the More sheet", (role) => {
    const reachable = new Set([
      ...mobileTabsForRole(role).map((t) => t.href),
      ...moreItemsForRole(role).map((i) => i.href),
    ]);
    const pages = navForRole(role).flatMap((i) => (i.children ? i.children : [i]));
    for (const page of pages) expect(reachable.has(page.href)).toBe(true);
  });

  it("does not repeat tab pages in the More sheet", () => {
    const more = moreItemsForRole("MANAGER").map((i) => i.href);
    expect(more).not.toContain("/units");
    expect(more).toContain("/billing/payments");
  });

  it("lets accountants open the read only pages the role matrix allows (leases, units, tenants, maintenance, inventory, property and rates)", () => {
    expect(canAccessPath("ACCOUNTANT", "/leases")).toBe(true);
    expect(canAccessPath("ACCOUNTANT", "/leases/abc")).toBe(true);
    expect(moreItemsForRole("ACCOUNTANT").map((i) => i.href)).toContain("/leases");
    expect(canAccessPath("MAINTENANCE", "/leases")).toBe(false);
    for (const href of [
      "/units",
      "/tenants",
      "/maintenance",
      "/inventory",
      "/settings/property",
      "/settings/rates",
    ]) {
      expect(canAccessPath("ACCOUNTANT", href)).toBe(true);
    }
    expect(canAccessPath("ACCOUNTANT", "/settings/users")).toBe(false);
  });
});
