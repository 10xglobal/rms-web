import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  notificationsApi,
  notificationTemplatesApi,
  type Id,
  type NotificationFilters,
  type SendNotificationRequest,
  type UpdateNotificationTemplateRequest,
} from "@/lib/api";
import { useInvalidate } from "@/lib/query/invalidate";

export function useNotifications(filters: NotificationFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["notifications", "list", filters],
    queryFn: () => notificationsApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

/** In app inbox of the signed in staff user, for the bell in the top bar. */
export function useMyInbox() {
  return useNotifications({ page: 1, pageSize: 20, channel: "IN_APP", mine: true });
}

export function useMarkNotificationRead() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: Id) => notificationsApi.markRead(id),
    onSuccess: () => invalidate("notifications"),
  });
}

export function useMarkAllNotificationsRead() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => invalidate("notifications"),
  });
}

export function useSendNotification() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: SendNotificationRequest) => notificationsApi.send(body),
    onSuccess: () => invalidate("notifications"),
  });
}

export function useNotificationTemplates() {
  return useQuery({ queryKey: ["templates"], queryFn: () => notificationTemplatesApi.list() });
}

export function useUpdateNotificationTemplate() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdateNotificationTemplateRequest }) =>
      notificationTemplatesApi.update(id, body),
    onSuccess: () => invalidate("templates"),
  });
}

export function usePreviewNotificationTemplate() {
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdateNotificationTemplateRequest }) =>
      notificationTemplatesApi.preview(id, body),
  });
}
