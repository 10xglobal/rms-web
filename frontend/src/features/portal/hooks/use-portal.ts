import { useMutation, useQueries, useQuery } from "@tanstack/react-query";
import {
  inspectionsApi,
  meApi,
  paymentInfoApi,
  settlementsApi,
  type Inspection,
  type DepositSettlement,
  type NotificationPreferences,
  type UpdateMyContactRequest,
} from "@/lib/api";
import { useInvalidate } from "@/lib/query/invalidate";
import { useInspections } from "@/features/inventory/hooks/use-inventory";
import { useLeases } from "@/features/leases/hooks/use-leases";
import { useSettlements } from "@/features/settlements/hooks/use-settlements";
import { currentLease } from "../lib/portal";

/** The tenant's lease: the live one, or the most recent when none is live. */
export function useMyLease() {
  const query = useLeases();
  return { ...query, lease: currentLease(query.data?.items ?? []) };
}

export function useMyTenant() {
  return useQuery({ queryKey: ["tenants", "me"], queryFn: () => meApi.tenant() });
}

export function useUpdateMyContact() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: UpdateMyContactRequest) => meApi.updateContact(body),
    onSuccess: () => invalidate("tenants"),
  });
}

export function useMyPreferences() {
  return useQuery({
    queryKey: ["tenants", "me", "preferences"],
    queryFn: () => meApi.preferences(),
  });
}

export function useUpdateMyPreferences() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: NotificationPreferences) => meApi.updatePreferences(body),
    onSuccess: () => invalidate("tenants"),
  });
}

export function usePaymentInfo() {
  return useQuery({
    queryKey: ["properties", "payment-info"],
    queryFn: () => paymentInfoApi.get(),
  });
}

export interface PendingSignature {
  kind: "INSPECTION" | "SETTLEMENT";
  id: string;
  title: string;
  description: string;
  date: string;
  inspection?: Inspection;
  settlement?: DepositSettlement;
}

/**
 * Inspections and settlements waiting for this tenant's signature. The lists do not say who has
 * signed, so each open record is read in full to check for a tenant signature.
 */
export function usePendingSignatures() {
  const inspections = useInspections();
  const settlements = useSettlements();
  const openInspections = (inspections.data?.items ?? []).filter((i) => i.status === "COMPLETED");
  const openSettlements = (settlements.data?.items ?? []).filter(
    (s) => s.status === "DRAFT" || s.status === "PENDING_APPROVAL",
  );
  const inspectionDetails = useQueries({
    queries: openInspections.map((i) => ({
      queryKey: ["inspections", "detail", i.id],
      queryFn: () => inspectionsApi.get(i.id),
    })),
  });
  const settlementDetails = useQueries({
    queries: openSettlements.map((s) => ({
      queryKey: ["settlements", "detail", s.id],
      queryFn: () => settlementsApi.get(s.id),
    })),
  });

  const items: PendingSignature[] = [];
  openInspections.forEach((i, index) => {
    const detail = inspectionDetails[index]?.data;
    if (!detail || detail.signatures.some((s) => s.signerType === "TENANT")) return;
    items.push({
      kind: "INSPECTION",
      id: i.id,
      title: `${i.type === "MOVE_IN" ? "Move in" : "Move out"} inspection`,
      description: `Unit ${i.unitNo}. Review the condition report and sign to confirm it.`,
      date: i.date,
      inspection: i,
    });
  });
  openSettlements.forEach((s, index) => {
    const detail = settlementDetails[index]?.data;
    if (!detail || detail.signatures.some((sig) => sig.signerType === "TENANT")) return;
    items.push({
      kind: "SETTLEMENT",
      id: s.id,
      title: "Deposit settlement statement",
      description: `Unit ${s.unitNo}. Review the deductions and sign to accept.`,
      date: s.createdAt.slice(0, 10),
      settlement: s,
    });
  });

  const loading =
    inspections.isLoading ||
    settlements.isLoading ||
    inspectionDetails.some((q) => q.isLoading) ||
    settlementDetails.some((q) => q.isLoading);
  return { items, isLoading: loading };
}
