import { client } from "../client";
import type {
  CreateTenantRequest,
  Id,
  Paginated,
  Tenant,
  TenantFilters,
  UpdateTenantRequest,
} from "../types";

export const tenantsApi = {
  list: (query?: TenantFilters) => client.get<Paginated<Tenant>>("/tenants", query),
  get: (id: Id) => client.get<Tenant>(`/tenants/${id}`),
  create: (body: CreateTenantRequest) => client.post<Tenant>("/tenants", body),
  update: (id: Id, body: UpdateTenantRequest) => client.patch<Tenant>(`/tenants/${id}`, body),
};
