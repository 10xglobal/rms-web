"use client";

import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Query key roots. Every hook builds its keys as `[root, ...details]`, so invalidating a root
 * refreshes every list and detail for that resource.
 */
export type QueryRoot =
  | "dashboard"
  | "units"
  | "properties"
  | "tenants"
  | "leases"
  | "rent-revisions"
  | "invoices"
  | "payments"
  | "receipts"
  | "penalties"
  | "maintenance"
  | "expenses"
  | "expense-categories"
  | "inventory"
  | "inspections"
  | "settlements"
  | "notifications"
  | "templates"
  | "reminders"
  | "reports"
  | "users"
  | "roles"
  | "audit-logs"
  | "billing-settings";

/** Everything a payment, invoice or penalty change can affect. */
export const MONEY_ROOTS: QueryRoot[] = [
  "dashboard",
  "invoices",
  "payments",
  "receipts",
  "penalties",
  "leases",
  "reports",
  "settlements",
  "notifications",
];

/** Returns a function that invalidates the given roots. Mutations call it from `onSuccess`. */
export function useInvalidate() {
  const queryClient = useQueryClient();
  return useCallback(
    (...roots: QueryRoot[]) =>
      Promise.all(roots.map((root) => queryClient.invalidateQueries({ queryKey: [root] }))),
    [queryClient],
  );
}
