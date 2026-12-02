import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  propertiesApi,
  unitsApi,
  type CreatePropertyRequest,
  type CreateUnitRequest,
  type Id,
  type ListQuery,
  type UnitFilters,
  type UpdatePropertyRequest,
  type UpdateUnitRequest,
} from "@/lib/api";
import { useInvalidate } from "@/lib/query/invalidate";

/** Defaults to every unit: the grid filters and paginates in the browser. */
export function useUnits(filters: UnitFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["units", "list", filters],
    queryFn: () => unitsApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

export function useUnit(id: Id | undefined) {
  return useQuery({
    queryKey: ["units", "detail", id],
    queryFn: () => unitsApi.get(id as Id),
    enabled: !!id,
  });
}

export function useCreateUnit() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreateUnitRequest) => unitsApi.create(body),
    onSuccess: () => invalidate("units", "dashboard", "properties"),
  });
}

export function useUpdateUnit() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdateUnitRequest }) => unitsApi.update(id, body),
    onSuccess: () => invalidate("units", "dashboard"),
  });
}

export function useProperties(query: ListQuery = ALL_ROWS) {
  return useQuery({
    queryKey: ["properties", "list", query],
    queryFn: () => propertiesApi.list(query),
  });
}

export function useCreateProperty() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreatePropertyRequest) => propertiesApi.create(body),
    onSuccess: () => invalidate("properties"),
  });
}

export function useUpdateProperty() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdatePropertyRequest }) =>
      propertiesApi.update(id, body),
    onSuccess: () => invalidate("properties"),
  });
}
