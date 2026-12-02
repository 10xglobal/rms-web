import { client, type DownloadedFile } from "../client";
import type {
  Id,
  Paginated,
  Receipt,
  ReceiptFilters,
} from "../types";

export const receiptsApi = {
  list: (query?: ReceiptFilters) => client.get<Paginated<Receipt>>("/receipts", query),
  get: (id: Id) => client.get<Receipt>(`/receipts/${id}`),
  pdf: (id: Id): Promise<DownloadedFile> => client.download(`/receipts/${id}/pdf`),
};
