import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  tenantsApi,
  type CreateTenantRequest,
  type Id,
  type TenantFilters,
  type UpdateTenantRequest,
} from "@/lib/api";
import { useInvalidate } from "@/lib/query/invalidate";

/** Defaults to every tenant: the grid filters and paginates in the browser. */
export function useTenants(filters: TenantFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["tenants", "list", filters],
    queryFn: () => tenantsApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

export function useTenant(id: Id | undefined) {
  return useQuery({
    queryKey: ["tenants", "detail", id],
    queryFn: () => tenantsApi.get(id as Id),
    enabled: !!id,
  });
}

export function useCreateTenant() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreateTenantRequest) => tenantsApi.create(body),
    onSuccess: () => invalidate("tenants"),
  });
}

export function useUpdateTenant() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdateTenantRequest }) =>
      tenantsApi.update(id, body),
    onSuccess: () => invalidate("tenants", "leases"),
  });
}
