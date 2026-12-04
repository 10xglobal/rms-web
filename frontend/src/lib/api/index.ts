/**
 * The only way the UI talks to the backend. Import services from here:
 * `import { unitsApi, invoicesApi } from "@/lib/api"`.
 * Each service method maps to one endpoint under /api/v1, see docs/api-contract.md.
 */
export * from "./types";
export { ApiError, errorMessage } from "./errors";
export {
  client,
  saveFile,
  setUnauthorizedHandler,
  USE_MOCKS,
  API_ORIGIN,
  API_PREFIX,
} from "./client";
export type { DownloadedFile } from "./client";
export { getStoredToken, storeToken, clearToken } from "./token";
export { ALL_ROWS, MAX_PAGE_SIZE, buildQueryString, toSearchParams } from "./query";

export * from "./services/audit-logs";
export * from "./services/auth";
export * from "./services/dashboard";
export * from "./services/expenses";
export * from "./services/inspections";
export * from "./services/inventory";
export * from "./services/invoices";
export * from "./services/leases";
export * from "./services/maintenance";
export * from "./services/me";
export * from "./services/notifications";
export * from "./services/payments";
export * from "./services/penalties";
export * from "./services/properties";
export * from "./services/receipts";
export * from "./services/rent-revisions";
export * from "./services/reports";
export * from "./services/settings";
export * from "./services/settlements";
export * from "./services/tenants";
export * from "./services/units";
export * from "./services/users";
