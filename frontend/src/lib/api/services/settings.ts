import { client } from "../client";
import type {
  BillingSettings,
  ReminderSchedule,
  UpdateBillingSettingsRequest,
  UpdateReminderScheduleRequest,
} from "../types";

export const billingSettingsApi = {
  get: () => client.get<BillingSettings>("/settings/billing"),
  update: (body: UpdateBillingSettingsRequest) =>
    client.put<BillingSettings>("/settings/billing", body),
};

export const reminderScheduleApi = {
  get: () => client.get<ReminderSchedule>("/settings/reminders"),
  update: (body: UpdateReminderScheduleRequest) =>
    client.put<ReminderSchedule>("/settings/reminders", body),
};
