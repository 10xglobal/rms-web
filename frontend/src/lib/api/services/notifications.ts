import { client } from "../client";
import type {
  Id,
  Notification,
  NotificationFilters,
  NotificationTemplate,
  Paginated,
  SendNotificationRequest,
  TemplatePreview,
  UpdateNotificationTemplateRequest,
} from "../types";

export const notificationsApi = {
  list: (query?: NotificationFilters) =>
    client.get<Paginated<Notification>>("/notifications", query),
  markRead: (id: Id) => client.post<Notification>(`/notifications/${id}/read`),
  markAllRead: () => client.post<void>("/notifications/read-all"),
  send: (body: SendNotificationRequest) => client.post<Notification>("/notifications/send", body),
};

export const notificationTemplatesApi = {
  list: () => client.get<NotificationTemplate[]>("/notification-templates"),
  update: (id: Id, body: UpdateNotificationTemplateRequest) =>
    client.patch<NotificationTemplate>(`/notification-templates/${id}`, body),
  preview: (id: Id, body: UpdateNotificationTemplateRequest) =>
    client.post<TemplatePreview>(`/notification-templates/${id}/preview`, body),
};
