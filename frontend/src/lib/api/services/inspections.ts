import { client, type DownloadedFile } from "../client";
import type {
  CreateInspectionRequest,
  CreateSignatureRequest,
  FileRef,
  Id,
  Inspection,
  InspectionComparison,
  InspectionDetail,
  InspectionFilters,
  InspectionLine,
  ListQuery,
  Paginated,
  Signature,
  UpdateInspectionLineRequest,
} from "../types";

export const inspectionsApi = {
  list: (query?: InspectionFilters) => client.get<Paginated<Inspection>>("/inspections", query),
  get: (id: Id) => client.get<InspectionDetail>(`/inspections/${id}`),
  /** Starts an inspection and copies the unit inventory into inspection lines. */
  create: (body: CreateInspectionRequest) => client.post<InspectionDetail>("/inspections", body),
  updateLine: (id: Id, lineId: Id, body: UpdateInspectionLineRequest) =>
    client.patch<InspectionLine>(`/inspections/${id}/lines/${lineId}`, body),
  /** Form field: `file` (image). */
  addLinePhoto: (id: Id, lineId: Id, form: FormData) =>
    client.upload<FileRef>(`/inspections/${id}/lines/${lineId}/photos`, form),
  complete: (id: Id) => client.post<Inspection>(`/inspections/${id}/complete`),
  sign: (id: Id, body: CreateSignatureRequest) =>
    client.post<Signature>(`/inspections/${id}/signatures`, body),
  /** Move-in versus move-out comparison, valid for a move-out inspection. */
  compare: (id: Id) => client.get<InspectionComparison>(`/inspections/${id}/compare`),
  pdf: (id: Id): Promise<DownloadedFile> => client.download(`/inspections/${id}/pdf`),
};

export type { ListQuery };
