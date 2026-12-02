import { client, type DownloadedFile } from "../client";
import type {
  CreateSignatureRequest,
  DepositSettlement,
  Id,
  Paginated,
  SettlementDetail,
  SettlementFilters,
  Signature,
} from "../types";

export const settlementsApi = {
  list: (query?: SettlementFilters) =>
    client.get<Paginated<DepositSettlement>>("/settlements", query),
  get: (id: Id) => client.get<SettlementDetail>(`/settlements/${id}`),
  /** Calculates (or recalculates a draft) from the lease ledger and the move-out inspection. */
  calculate: (leaseId: Id) => client.post<SettlementDetail>(`/settlements/${leaseId}`),
  sign: (id: Id, body: CreateSignatureRequest) =>
    client.post<Signature>(`/settlements/${id}/signatures`, body),
  approve: (id: Id) => client.post<SettlementDetail>(`/settlements/${id}/approve`),
  /** Marks the refund paid or the balance collected and closes the lease. */
  complete: (id: Id) => client.post<SettlementDetail>(`/settlements/${id}/complete`),
  statementPdf: (id: Id): Promise<DownloadedFile> =>
    client.download(`/settlements/${id}/statement/pdf`),
};
