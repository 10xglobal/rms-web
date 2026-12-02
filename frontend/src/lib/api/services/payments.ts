import { client } from "../client";
import type {
  CreatePaymentRequest,
  CreatePaymentResponse,
  Id,
  Paginated,
  Payment,
  PaymentDetail,
  PaymentFilters,
} from "../types";

export const paymentsApi = {
  list: (query?: PaymentFilters) => client.get<Paginated<Payment>>("/payments", query),
  get: (id: Id) => client.get<PaymentDetail>(`/payments/${id}`),
  /** Records the payment, allocates it and issues the receipt in one transaction. */
  create: (body: CreatePaymentRequest) => client.post<CreatePaymentResponse>("/payments", body),
};
