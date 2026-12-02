import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  leasesApi,
  rentRevisionsApi,
  type CreateLeaseRequest,
  type CreateRentRevisionRequest,
  type Id,
  type LeaseFilters,
  type LedgerFilters,
  type RenewLeaseRequest,
  type RentRevisionFilters,
  type TerminateLeaseRequest,
  type UpdateLeaseRequest,
} from "@/lib/api";
import { useInvalidate } from "@/lib/query/invalidate";

export function useLeases(filters: LeaseFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["leases", "list", filters],
    queryFn: () => leasesApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

/** Leases ending within 30, 60 or 90 days, for the renewal board. */
export function useExpiringLeases(days: 30 | 60 | 90) {
  return useLeases({ ...ALL_ROWS, status: "ACTIVE", expiringWithinDays: days, sort: "endDate" });
}

export function useLease(id: Id | undefined) {
  return useQuery({
    queryKey: ["leases", "detail", id],
    queryFn: () => leasesApi.get(id as Id),
    enabled: !!id,
  });
}

export function useLeaseBalance(id: Id | undefined) {
  return useQuery({
    queryKey: ["leases", "balance", id],
    queryFn: () => leasesApi.balance(id as Id),
    enabled: !!id,
  });
}

export function useLeaseLedger(id: Id | undefined, filters: LedgerFilters = {}) {
  return useQuery({
    queryKey: ["leases", "ledger", id, filters],
    queryFn: () => leasesApi.ledger(id as Id, filters),
    enabled: !!id,
    placeholderData: keepPreviousData,
  });
}

export function useLeaseAgreements(id: Id | undefined) {
  return useQuery({
    queryKey: ["leases", "agreements", id],
    queryFn: () => leasesApi.agreements(id as Id),
    enabled: !!id,
  });
}

export function useLeaseRentRevisions(id: Id | undefined) {
  return useQuery({
    queryKey: ["leases", "revisions", id],
    queryFn: () => leasesApi.rentRevisions(id as Id),
    enabled: !!id,
  });
}

export function useRentRevisions(filters: RentRevisionFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["rent-revisions", "list", filters],
    queryFn: () => rentRevisionsApi.list(filters),
  });
}

const LEASE_AFFECTED = ["leases", "units", "tenants", "dashboard"] as const;

export function useCreateLease() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreateLeaseRequest) => leasesApi.create(body),
    onSuccess: () => invalidate(...LEASE_AFFECTED),
  });
}

export function useUpdateLease() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdateLeaseRequest }) => leasesApi.update(id, body),
    onSuccess: () => invalidate(...LEASE_AFFECTED),
  });
}

export function useRenewLease() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: RenewLeaseRequest }) => leasesApi.renew(id, body),
    onSuccess: () => invalidate(...LEASE_AFFECTED),
  });
}

export function useTerminateLease() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: TerminateLeaseRequest }) =>
      leasesApi.terminate(id, body),
    onSuccess: () => invalidate(...LEASE_AFFECTED, "settlements"),
  });
}

export function useUploadAgreement() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, form }: { id: Id; form: FormData }) => leasesApi.uploadAgreement(id, form),
    onSuccess: () => invalidate("leases"),
  });
}

export function useCreateRentRevision() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: CreateRentRevisionRequest }) =>
      leasesApi.createRentRevision(id, body),
    onSuccess: () => invalidate("leases", "rent-revisions"),
  });
}
