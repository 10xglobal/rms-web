import { client, type DownloadedFile } from "../client";
import type {
  AgreementDocument,
  CreateLeaseRequest,
  CreateRentRevisionRequest,
  Id,
  Lease,
  LeaseBalance,
  LeaseFilters,
  LedgerEntry,
  LedgerFilters,
  OutstandingCharge,
  Paginated,
  RenewLeaseRequest,
  RentRevision,
  TerminateLeaseRequest,
  UpdateLeaseRequest,
} from "../types";

export const leasesApi = {
  list: (query?: LeaseFilters) => client.get<Paginated<Lease>>("/leases", query),
  get: (id: Id) => client.get<Lease>(`/leases/${id}`),
  create: (body: CreateLeaseRequest) => client.post<Lease>("/leases", body),
  update: (id: Id, body: UpdateLeaseRequest) => client.patch<Lease>(`/leases/${id}`, body),
  renew: (id: Id, body: RenewLeaseRequest) => client.post<Lease>(`/leases/${id}/renew`, body),
  terminate: (id: Id, body: TerminateLeaseRequest) =>
    client.post<Lease>(`/leases/${id}/terminate`, body),
  balance: (id: Id) => client.get<LeaseBalance>(`/leases/${id}/balance`),
  /** Unpaid items a payment can be applied to, in AUTO allocation order. */
  outstandingCharges: (id: Id) =>
    client.get<OutstandingCharge[]>(`/leases/${id}/outstanding-charges`),
  ledger: (id: Id, query?: LedgerFilters) =>
    client.get<Paginated<LedgerEntry>>(`/leases/${id}/ledger`, query),

  agreements: (id: Id) => client.get<AgreementDocument[]>(`/leases/${id}/agreements`),
  /** Form fields: `file` (PDF or image) and optional `notes`. Each upload is a new version. */
  uploadAgreement: (id: Id, form: FormData) =>
    client.upload<AgreementDocument>(`/leases/${id}/agreements`, form),
  downloadAgreement: (id: Id, agreementId: Id): Promise<DownloadedFile> =>
    client.download(`/leases/${id}/agreements/${agreementId}/download`),

  rentRevisions: (id: Id) => client.get<RentRevision[]>(`/leases/${id}/rent-revisions`),
  createRentRevision: (id: Id, body: CreateRentRevisionRequest) =>
    client.post<RentRevision>(`/leases/${id}/rent-revisions`, body),
};
