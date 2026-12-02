import { client } from "../client";
import type {
  BillingSettings,
  UpdateBillingSettingsRequest,
} from "../types";

export const billingSettingsApi = {
  get: () => client.get<BillingSettings>("/settings/billing"),
  update: (body: UpdateBillingSettingsRequest) => client.put<BillingSettings>("/settings/billing", body),
};
