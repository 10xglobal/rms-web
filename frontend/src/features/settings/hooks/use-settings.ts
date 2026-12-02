import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  auditLogsApi,
  billingSettingsApi,
  rolesApi,
  usersApi,
  type AuditLogFilters,
  type BillingSettings,
  type CreateUserRequest,
  type Id,
  type UpdateRolePermissionsRequest,
  type UpdateUserRequest,
  type UserFilters,
} from "@/lib/api";
import { useInvalidate } from "@/lib/query/invalidate";

export function useBillingSettings() {
  return useQuery({ queryKey: ["billing-settings"], queryFn: () => billingSettingsApi.get() });
}

export function useUpdateBillingSettings() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: BillingSettings) => billingSettingsApi.update(body),
    onSuccess: () => invalidate("billing-settings", "audit-logs"),
  });
}

export function useUsers(filters: UserFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["users", "list", filters],
    queryFn: () => usersApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

export function useCreateUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreateUserRequest) => usersApi.create(body),
    onSuccess: () => invalidate("users"),
  });
}

export function useUpdateUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdateUserRequest }) => usersApi.update(id, body),
    onSuccess: () => invalidate("users"),
  });
}

export function useRoles() {
  return useQuery({ queryKey: ["roles"], queryFn: () => rolesApi.list() });
}

export function useUpdateRolePermissions() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdateRolePermissionsRequest }) =>
      rolesApi.updatePermissions(id, body),
    onSuccess: () => invalidate("roles", "audit-logs"),
  });
}

export function useAuditLogs(filters: AuditLogFilters = { page: 1, pageSize: 50 }) {
  return useQuery({
    queryKey: ["audit-logs", "list", filters],
    queryFn: () => auditLogsApi.list(filters),
    placeholderData: keepPreviousData,
  });
}
