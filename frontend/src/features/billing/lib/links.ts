import type { Id } from "@/lib/api/types";

/** Link that opens Record Payment, optionally pre-filled from a lease, tenant or invoice. */
export function recordPaymentHref(
  params: { leaseId?: Id; tenantId?: Id; invoiceId?: Id } = {},
): string {
  const query = new URLSearchParams({ new: "1" });
  if (params.leaseId) query.set("leaseId", params.leaseId);
  if (params.tenantId) query.set("tenantId", params.tenantId);
  if (params.invoiceId) query.set("invoiceId", params.invoiceId);
  return `/billing/payments?${query.toString()}`;
}
