import { client, type DownloadedFile } from "../client";
import type {
  Id,
  Paginated,
  RentRevision,
  RentRevisionFilters,
} from "../types";

export const rentRevisionsApi = {
  list: (query?: RentRevisionFilters) => client.get<Paginated<RentRevision>>("/rent-revisions", query),
  noticePdf: (id: Id): Promise<DownloadedFile> => client.download(`/rent-revisions/${id}/notice/pdf`),
};
