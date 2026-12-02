import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  maintenanceApi,
  type CreateCostLineRequest,
  type CreateMaintenanceJobRequest,
  type Id,
  type MaintenanceFilters,
  type UpdateMaintenanceJobRequest,
} from "@/lib/api";
import { MONEY_ROOTS, useInvalidate } from "@/lib/query/invalidate";

export function useMaintenanceJobs(filters: MaintenanceFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["maintenance", "list", filters],
    queryFn: () => maintenanceApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

export function useMaintenanceJob(id: Id | undefined) {
  return useQuery({
    queryKey: ["maintenance", "detail", id],
    queryFn: () => maintenanceApi.get(id as Id),
    enabled: !!id,
  });
}

export function useCreateMaintenanceJob() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreateMaintenanceJobRequest) => maintenanceApi.create(body),
    onSuccess: () => invalidate("maintenance", "dashboard"),
  });
}

export function useUpdateMaintenanceJob() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdateMaintenanceJobRequest }) =>
      maintenanceApi.update(id, body),
    onSuccess: () => invalidate("maintenance", "dashboard"),
  });
}

export function useAddCostLine() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: CreateCostLineRequest }) =>
      maintenanceApi.addCostLine(id, body),
    onSuccess: () => invalidate("maintenance"),
  });
}

export function useRemoveCostLine() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, lineId }: { id: Id; lineId: Id }) =>
      maintenanceApi.removeCostLine(id, lineId),
    onSuccess: () => invalidate("maintenance"),
  });
}

/** Completing locks the costs. A chargeable job also gets a maintenance invoice. */
export function useCompleteMaintenanceJob() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: Id) => maintenanceApi.complete(id),
    onSuccess: () => invalidate("maintenance", "expenses", ...MONEY_ROOTS),
  });
}

export function useGenerateMaintenanceInvoice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: Id) => maintenanceApi.generateInvoice(id),
    onSuccess: () => invalidate("maintenance", ...MONEY_ROOTS),
  });
}
