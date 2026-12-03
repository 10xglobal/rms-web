"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellOff, CheckCheck } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage, type Notification } from "@/lib/api";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useMyInbox,
  useUnreadCount,
} from "../hooks/use-notifications";
import { relatedHref } from "../lib/notifications";
import { NotificationItem } from "./notification-item";

/**
 * The bell in the top bar. Shows the unread count and opens the in app alerts: a bottom sheet on
 * phones, a card under the bar from md.
 */
export function NotificationBell({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const inbox = useMyInbox();
  const unread = useUnreadCount().data ?? 0;
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const items = inbox.data?.items ?? [];

  function openItem(notification: Notification) {
    if (notification.readAt === null) markRead.mutate(notification.id);
    const href = relatedHref(notification.relatedRef);
    if (href) {
      setOpen(false);
      router.push(href);
    }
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
    <>
      <Button
        variant="ghost"
        size="icon"
        className={cn("relative", className)}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Bell />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1 flex min-w-[1.1rem] items-center justify-center rounded-full bg-danger px-1 text-[10px] leading-[1.1rem] font-bold text-white ring-2 ring-white"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className="h-[80dvh] md:inset-x-auto md:top-16 md:right-4 md:bottom-auto md:h-auto md:max-h-[36rem] md:w-[26rem] md:rounded-2xl md:border"
        >
          <div className="flex items-start justify-between gap-3 px-5 pt-1 pr-16 pb-3">
            <div>
              <SheetTitle className="text-lg font-semibold">Notifications</SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                {unread > 0 ? `${unread} unread` : "You are all caught up"}
              </SheetDescription>
            </div>
          </div>
          <div className="flex gap-2 px-5 pb-2">
            <Button
              size="sm"
              variant="outline"
              disabled={unread === 0 || markAll.isPending}
              onClick={onMarkAll}
            >
              <CheckCheck /> Mark all as read
            </Button>
            <Button size="sm" variant="ghost" asChild onClick={() => setOpen(false)}>
              <Link href="/notifications">See all</Link>
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {inbox.isLoading ? (
              <div className="space-y-2 px-3">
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
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
