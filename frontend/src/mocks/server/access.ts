import type { Role } from "@/lib/api/types";

/** Role groups used by the handlers. They mirror the matrix in docs/api-contract.md. */
export const SA: readonly Role[] = ["SUPER_ADMIN"];
export const SA_MG: readonly Role[] = ["SUPER_ADMIN", "MANAGER"];
export const SA_AC: readonly Role[] = ["SUPER_ADMIN", "ACCOUNTANT"];
export const SA_MG_AC: readonly Role[] = ["SUPER_ADMIN", "MANAGER", "ACCOUNTANT"];
export const STAFF: readonly Role[] = ["SUPER_ADMIN", "MANAGER", "ACCOUNTANT", "MAINTENANCE"];
export const SA_MG_MT: readonly Role[] = ["SUPER_ADMIN", "MANAGER", "MAINTENANCE"];
export const SA_MG_TN: readonly Role[] = ["SUPER_ADMIN", "MANAGER", "TENANT"];
export const SA_MG_AC_TN: readonly Role[] = ["SUPER_ADMIN", "MANAGER", "ACCOUNTANT", "TENANT"];
export const ALL: readonly Role[] = [
  "SUPER_ADMIN",
  "MANAGER",
  "ACCOUNTANT",
  "MAINTENANCE",
  "TENANT",
];
