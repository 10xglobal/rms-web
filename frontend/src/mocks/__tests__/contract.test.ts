import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/api/types";
import { ROUTES } from "../server/handlers";

const CODES: Record<Role, string> = {
  SUPER_ADMIN: "SA",
  MANAGER: "MG",
  ACCOUNTANT: "AC",
  MAINTENANCE: "MT",
  TENANT: "TN",
};

const DOC = fileURLToPath(new URL("../../../../docs/api-contract.md", import.meta.url));

const normalize = (path: string) => path.replace(/\{[^}]+\}|:[A-Za-z]+/g, "{}");

interface DocRow {
  key: string;
  roles: string;
}

function readDocRows(): DocRow[] {
  const rows: DocRow[] = [];
  for (const line of readFileSync(DOC, "utf8").split(/\r?\n/)) {
    const cells = line.split("|").map((c) => c.trim());
    const [, method, path, roles] = cells;
    if (!/^(GET|POST|PUT|PATCH|DELETE)$/.test(method ?? "")) continue;
    rows.push({
      key: `${method} ${normalize(path)}`,
      roles: roles
        .split(",")
        .map((r) => r.trim())
        .sort()
        .join(","),
    });
  }
  return rows;
}

function routeRoles(access: (typeof ROUTES)[number]["access"]): string {
  return typeof access === "string"
    ? access
    : access
        .map((role) => CODES[role])
        .sort()
        .join(",");
}

describe("docs/api-contract.md", () => {
  const docRows = readDocRows();
  const routeKeys = ROUTES.map((r) => `${r.method.toUpperCase()} ${normalize(r.path)}`);

  it("documents every endpoint the mock server implements", () => {
    const documented = new Set(docRows.map((r) => r.key));
    expect(routeKeys.filter((key) => !documented.has(key))).toEqual([]);
  });

  it("does not document endpoints the mock server lacks", () => {
    const implemented = new Set(routeKeys);
    expect(docRows.map((r) => r.key).filter((key) => !implemented.has(key))).toEqual([]);
  });

  it("lists the same roles as the mock server enforces", () => {
    const byKey = new Map(docRows.map((r) => [r.key, r.roles]));
    const mismatches = ROUTES.flatMap((r) => {
      const key = `${r.method.toUpperCase()} ${normalize(r.path)}`;
      const expected = routeRoles(r.access);
      const actual = byKey.get(key);
      return actual === expected ? [] : [`${key}: doc ${actual}, server ${expected}`];
    });
    expect(mismatches).toEqual([]);
  });

  it("has no duplicate rows", () => {
    expect(new Set(docRows.map((r) => r.key)).size).toBe(docRows.length);
  });
});
