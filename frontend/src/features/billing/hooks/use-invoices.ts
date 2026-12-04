import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  invoicesApi,
  type CreateInvoiceRequest,
  type Id,
  type InvoiceFilters,
} from "@/lib/api";
import { MONEY_ROOTS, useInvalidate } from "@/lib/query/invalidate";

/** Defaults to every invoice: the grid filters and paginates in the browser. */
export function useInvoices(filters: InvoiceFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["invoices", "list", filters],
    queryFn: () => invoicesApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

export function useInvoice(id: Id | undefined) {
  return useQuery({
    queryKey: ["invoices", "detail", id],
    queryFn: () => invoicesApi.get(id as Id),
    enabled: !!id,
  });
}

export function useCreateInvoice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreateInvoiceRequest) => invoicesApi.create(body),
    onSuccess: () => invalidate(...MONEY_ROOTS),
  });
}
