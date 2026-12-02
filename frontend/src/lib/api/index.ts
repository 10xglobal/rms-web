import { createMockApi } from "@/mocks/api";
import { http, USE_MOCKS } from "./http";
import type {
  DashboardSummary,
  ForgotPasswordRequest,
  Invoice,
  ListParams,
  LoginRequest,
  LoginResponse,
  Paginated,
  Tenant,
  Unit,
  User,
} from "./types";

export * from "./types";
export { ApiError, getStoredToken, storeToken, clearToken, USE_MOCKS } from "./http";

/**
 * The only way the UI talks to the backend. Each method maps to one REST
 * endpoint documented in docs/api-contract.md.
 */
export interface RmsApi {
  auth: {
    login(request: LoginRequest): Promise<LoginResponse>;
    me(): Promise<User>;
    forgotPassword(request: ForgotPasswordRequest): Promise<void>;
  };
  dashboard: {
    summary(): Promise<DashboardSummary>;
  };
  units: {
    list(params?: ListParams): Promise<Paginated<Unit>>;
  };
  tenants: {
    list(params?: ListParams): Promise<Paginated<Tenant>>;
  };
  invoices: {
    list(params?: ListParams): Promise<Paginated<Invoice>>;
  };
}

function createHttpApi(): RmsApi {
  return {
    auth: {
      login: (request) => http.post<LoginResponse>("/auth/login", request),
      me: () => http.get<User>("/auth/me"),
      forgotPassword: (request) => http.post<void>("/auth/forgot-password", request),
    },
    dashboard: {
      summary: () => http.get<DashboardSummary>("/dashboard/summary"),
    },
    units: {
      list: (params) => http.get<Paginated<Unit>>("/units", { ...params }),
    },
    tenants: {
      list: (params) => http.get<Paginated<Tenant>>("/tenants", { ...params }),
    },
    invoices: {
      list: (params) => http.get<Paginated<Invoice>>("/invoices", { ...params }),
    },
  };
}

export const api: RmsApi = USE_MOCKS ? createMockApi() : createHttpApi();
