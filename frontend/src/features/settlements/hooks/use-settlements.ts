import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  settlementsApi,
  type CreateSignatureRequest,
  type Id,
  type SettlementFilters,
} from "@/lib/api";
import { MONEY_ROOTS, useInvalidate } from "@/lib/query/invalidate";

export function useSettlements(filters: SettlementFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["settlements", "list", filters],
    queryFn: () => settlementsApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

export function useSettlement(id: Id | undefined) {
  return useQuery({
    queryKey: ["settlements", "detail", id],
    queryFn: () => settlementsApi.get(id as Id),
    enabled: !!id,
  });
}

/** Creates or recalculates the draft settlement for a lease that is moving out. */
export function useCalculateSettlement() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (leaseId: Id) => settlementsApi.calculate(leaseId),
    onSuccess: () => invalidate("settlements"),
  });
}

export function useSignSettlement() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: CreateSignatureRequest }) =>
      settlementsApi.sign(id, body),
    onSuccess: () => invalidate("settlements"),
  });
}

export function useApproveSettlement() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: Id) => settlementsApi.approve(id),
    onSuccess: () => invalidate("settlements"),
  });
}

/** Completing posts the deposit adjustment and closes the lease, so billing data changes too. */
export function useCompleteSettlement() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: Id) => settlementsApi.complete(id),
    onSuccess: () =>
      invalidate("settlements", "inspections", "units", "tenants", "leases", ...MONEY_ROOTS),
  });
}
