import type { Lease, Role } from "@/lib/api/types";

/** Roles that may call `POST /leases/{id}/agreements` (api-contract.md 2.5). */
const AGREEMENT_UPLOAD_ROLES: readonly Role[] = ["SUPER_ADMIN", "MANAGER"];

export function canUploadAgreement(role: Role | null | undefined): boolean {
  return !!role && AGREEMENT_UPLOAD_ROLES.includes(role);
}

/** True when no agreement version was ever uploaded (`Lease.hasAgreement`). */
export function isMissingAgreement(lease: Pick<Lease, "hasAgreement">): boolean {
  return lease.hasAgreement === false;
}
