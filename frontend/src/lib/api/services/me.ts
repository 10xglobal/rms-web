import { client } from "../client";
import type {
  NotificationPreferences,
  PaymentInfo,
  Tenant,
  UpdateMyContactRequest,
} from "../types";

/** Endpoints for the signed in tenant. Every call is scoped to their own record. */
export const meApi = {
  tenant: () => client.get<Tenant>("/me/tenant"),
  updateContact: (body: UpdateMyContactRequest) => client.patch<Tenant>("/me/tenant", body),
  preferences: () => client.get<NotificationPreferences>("/me/notification-preferences"),
  updatePreferences: (body: NotificationPreferences) =>
    client.put<NotificationPreferences>("/me/notification-preferences", body),
};

export const paymentInfoApi = {
  get: () => client.get<PaymentInfo>("/property/payment-info"),
};
