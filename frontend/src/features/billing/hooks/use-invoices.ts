import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  invoicesApi,
  type CreateInvoiceRequest,
  type GenerateInvoicesRequest,
  type Id,
  type InvoiceFilters,
  type VoidInvoiceRequest,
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

export function useGenerateInvoices() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: GenerateInvoicesRequest) => invoicesApi.generate(body),
    onSuccess: () => invalidate(...MONEY_ROOTS),
  });
}

export function useSendInvoice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: Id) => invoicesApi.send(id),
    onSuccess: () => invalidate("invoices"),
  });
}

export function useVoidInvoice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: VoidInvoiceRequest }) => invoicesApi.void(id, body),
    onSuccess: () => invalidate(...MONEY_ROOTS),
  });
}
