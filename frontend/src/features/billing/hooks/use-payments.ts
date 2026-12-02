import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  paymentsApi,
  receiptsApi,
  type CreatePaymentRequest,
  type Id,
  type PaymentFilters,
  type ReceiptFilters,
} from "@/lib/api";
import { MONEY_ROOTS, useInvalidate } from "@/lib/query/invalidate";

export function usePayments(filters: PaymentFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["payments", "list", filters],
    queryFn: () => paymentsApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

export function usePayment(id: Id | undefined) {
  return useQuery({
    queryKey: ["payments", "detail", id],
    queryFn: () => paymentsApi.get(id as Id),
    enabled: !!id,
  });
}

/** Records a payment. Allocation is AUTO (oldest first) or MANUAL, see CreatePaymentRequest. */
export function useCreatePayment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreatePaymentRequest) => paymentsApi.create(body),
    onSuccess: () => invalidate(...MONEY_ROOTS),
  });
}

export function useReceipts(filters: ReceiptFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["receipts", "list", filters],
    queryFn: () => receiptsApi.list(filters),
    placeholderData: keepPreviousData,
  });
}
