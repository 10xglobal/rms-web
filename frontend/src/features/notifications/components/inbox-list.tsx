"use client";

import { useRouter } from "next/navigation";
import { BellOff, CheckCheck } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage, type Notification } from "@/lib/api";
import { toast } from "@/lib/toast";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useMyInbox,
  useUnreadCount,
} from "../hooks/use-notifications";
import { relatedHref } from "../lib/notifications";
import { NotificationItem } from "./notification-item";

/** The full list of in app alerts, for people who only have an inbox (tenants, maintenance). */
export function InboxList() {
  const router = useRouter();
  const inbox = useMyInbox();
  const unread = useUnreadCount().data ?? 0;
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const items = inbox.data?.items ?? [];

  function openItem(n: Notification) {
    if (n.readAt === null) markRead.mutate(n.id);
    const href = relatedHref(n.relatedRef);
    if (href) router.push(href);
  }

  async function onMarkAll() {
    try {
      await markAll.mutateAsync();
      toast.success("All caught up", "Every alert is marked as read.");
    } catch (error) {
      toast.error("Could not mark alerts as read", errorMessage(error));
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {unread > 0 ? `${unread} unread` : "You are all caught up"}
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={unread === 0 || markAll.isPending}
          onClick={onMarkAll}
        >
          <CheckCheck /> Mark all as read
        </Button>
      </div>
      <Card className="p-2">
        {inbox.isLoading ? (
          <div className="space-y-2 p-2">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-16 rounded-2xl" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={BellOff}
            tone="amber"
            title="No alerts yet"
            description="Reminders and updates for you will show up here."
          />
        ) : (
          <ul className="space-y-1">
            {items.map((n) => (
              <NotificationItem key={n.id} notification={n} onOpen={openItem} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
