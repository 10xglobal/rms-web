import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  leasesApi,
  paymentsApi,
  receiptsApi,
  type CreatePaymentRequest,
  type Id,
  type PaymentFilters,
  type ReversePaymentRequest,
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

/** Reverses a payment. Every money screen refetches because balances and statuses change. */
export function useReversePayment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: ReversePaymentRequest }) =>
      paymentsApi.reverse(id, body),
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

export function useReceipt(id: Id | undefined) {
  return useQuery({
    queryKey: ["receipts", "detail", id],
    queryFn: () => receiptsApi.get(id as Id),
    enabled: !!id,
  });
}

/** Unpaid items on a lease in allocation order. Refetched after every money change. */
export function useOutstandingCharges(leaseId: Id | undefined) {
  return useQuery({
    // Under the "leases" root so MONEY_ROOTS invalidation refreshes it.
    queryKey: ["leases", "outstanding", leaseId],
    queryFn: () => leasesApi.outstandingCharges(leaseId as Id),
    enabled: !!leaseId,
  });
}
