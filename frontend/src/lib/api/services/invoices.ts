import { client, type DownloadedFile } from "../client";
import type {
  CreateInvoiceRequest,
  GenerateInvoicesRequest,
  GenerateInvoicesResponse,
  Id,
  Invoice,
  InvoiceDetail,
  InvoiceFilters,
  Paginated,
  VoidInvoiceRequest,
} from "../types";

export const invoicesApi = {
  list: (query?: InvoiceFilters) => client.get<Paginated<Invoice>>("/invoices", query),
  get: (id: Id) => client.get<InvoiceDetail>(`/invoices/${id}`),
  create: (body: CreateInvoiceRequest) => client.post<Invoice>("/invoices", body),
  send: (id: Id) => client.post<Invoice>(`/invoices/${id}/send`),
  void: (id: Id, body: VoidInvoiceRequest) => client.post<Invoice>(`/invoices/${id}/void`, body),
  pdf: (id: Id): Promise<DownloadedFile> => client.download(`/invoices/${id}/pdf`),
  /** Runs the generate-invoices job for a period on demand. Idempotent. */
  generate: (body: GenerateInvoicesRequest) =>
    client.post<GenerateInvoicesResponse>("/invoices/generate", body),
};
