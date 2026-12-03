import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  inspectionsApi,
  inventoryApi,
  type CreateInspectionRequest,
  type CreateInventoryItemRequest,
  type CreateSignatureRequest,
  type Id,
  type InspectionFilters,
  type InventoryFilters,
  type UpdateInspectionLineRequest,
  type UpdateInventoryItemRequest,
} from "@/lib/api";
import { useInvalidate } from "@/lib/query/invalidate";

export function useInventory(filters: InventoryFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["inventory", "list", filters],
    queryFn: () => inventoryApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

export function useCreateInventoryItem() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreateInventoryItemRequest) => inventoryApi.create(body),
    onSuccess: () => invalidate("inventory"),
  });
}

export function useUpdateInventoryItem() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdateInventoryItemRequest }) =>
      inventoryApi.update(id, body),
    onSuccess: () => invalidate("inventory"),
  });
}

export function useRemoveInventoryItem() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: Id) => inventoryApi.remove(id),
    onSuccess: () => invalidate("inventory"),
  });
}

export function useAddInventoryItemPhoto() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, form }: { id: Id; form: FormData }) => inventoryApi.addPhoto(id, form),
    onSuccess: () => invalidate("inventory"),
  });
}

export function useInspections(filters: InspectionFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["inspections", "list", filters],
    queryFn: () => inspectionsApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

export function useInspection(id: Id | undefined) {
  return useQuery({
    queryKey: ["inspections", "detail", id],
    queryFn: () => inspectionsApi.get(id as Id),
    enabled: !!id,
  });
}

export function useInspectionComparison(id: Id | undefined) {
  return useQuery({
    queryKey: ["inspections", "compare", id],
    queryFn: () => inspectionsApi.compare(id as Id),
    enabled: !!id,
  });
}

export function useCreateInspection() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreateInspectionRequest) => inspectionsApi.create(body),
    onSuccess: () => invalidate("inspections"),
  });
}

export function useUpdateInspectionLine() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, lineId, body }: { id: Id; lineId: Id; body: UpdateInspectionLineRequest }) =>
      inspectionsApi.updateLine(id, lineId, body),
    onSuccess: () => invalidate("inspections"),
  });
}

export function useAddInspectionPhoto() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, lineId, form }: { id: Id; lineId: Id; form: FormData }) =>
      inspectionsApi.addLinePhoto(id, lineId, form),
    onSuccess: () => invalidate("inspections"),
  });
}

export function useCompleteInspection() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: Id) => inspectionsApi.complete(id),
    onSuccess: () => invalidate("inspections"),
  });
}

export function useSignInspection() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: CreateSignatureRequest }) =>
      inspectionsApi.sign(id, body),
    onSuccess: () => invalidate("inspections"),
  });
}
