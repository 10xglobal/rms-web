import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  penaltiesApi,
  type Id,
  type PenaltyFilters,
  type WaivePenaltyRequest,
} from "@/lib/api";
import { MONEY_ROOTS, useInvalidate } from "@/lib/query/invalidate";

export function usePenalties(filters: PenaltyFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["penalties", "list", filters],
    queryFn: () => penaltiesApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

/** Super Admin only. The reason is stored in the audit log. */
export function useWaivePenalty() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: WaivePenaltyRequest }) =>
      penaltiesApi.waive(id, body),
    onSuccess: () => invalidate(...MONEY_ROOTS),
  });
}
