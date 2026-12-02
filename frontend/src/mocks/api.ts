import { ApiError, getStoredToken } from "@/lib/api/http";
import type { RmsApi } from "@/lib/api";
import type { ListParams, Paginated } from "@/lib/api/types";
import { buildDashboardSummary, MOCK_INVOICES, MOCK_TENANTS, MOCK_UNITS, MOCK_USERS } from "./data";

const LATENCY_MS = 350;
const TOKEN_PREFIX = "mock-token:";

function delay<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS));
}

function paginate<T>(rows: T[], params: ListParams = {}): Paginated<T> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 10;
  const start = (page - 1) * pageSize;
  return { items: rows.slice(start, start + pageSize), total: rows.length, page, pageSize };
}

function matches(values: (string | number | null)[], search?: string): boolean {
  if (!search) return true;
  const needle = search.toLowerCase();
  return values.some((value) =>
    String(value ?? "")
      .toLowerCase()
      .includes(needle),
  );
}

/** In memory implementation of the API contract, used while the backend does not exist. */
export function createMockApi(): RmsApi {
  return {
    auth: {
      async login({ email, password }) {
        const user = MOCK_USERS.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
        if (!user || password.length < 4) {
          await delay(null);
          throw new ApiError(401, "Invalid email or password");
        }
        return delay({ user, accessToken: `${TOKEN_PREFIX}${user.id}` });
      },
      async me() {
        const token = getStoredToken();
        const user = token?.startsWith(TOKEN_PREFIX)
          ? MOCK_USERS.find((u) => u.id === token.slice(TOKEN_PREFIX.length))
          : undefined;
        if (!user) throw new ApiError(401, "Not signed in");
        return delay(user);
      },
      forgotPassword: () => delay(undefined),
    },
    dashboard: {
      summary: () => delay(buildDashboardSummary()),
    },
    units: {
      list: (params) =>
        delay(
          paginate(
            MOCK_UNITS.filter(
              (u) =>
                matches([u.code, u.block], params?.search) &&
                (!params?.status || u.status === params.status),
            ),
            params,
          ),
        ),
    },
    tenants: {
      list: (params) =>
        delay(
          paginate(
            MOCK_TENANTS.filter(
              (t) =>
                matches([t.fullName, t.email, t.unitCode], params?.search) &&
                (!params?.status || t.status === params.status),
            ),
            params,
          ),
        ),
    },
    invoices: {
      list: (params) =>
        delay(
          paginate(
            MOCK_INVOICES.filter(
              (i) =>
                matches([i.number, i.tenantName, i.unitCode], params?.search) &&
                (!params?.status || i.status === params.status),
            ),
            params,
          ),
        ),
    },
  };
}
