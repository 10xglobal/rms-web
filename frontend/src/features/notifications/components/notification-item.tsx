import { IconTile } from "@/components/common/icon-tile";
import type { Notification } from "@/lib/api";
import { cn } from "@/lib/utils";
import { EVENT_ICONS, timeAgo } from "../lib/notifications";

/** One in app alert: coloured tile, subject, two lines of text, age and an unread dot. */
export function NotificationItem({
  notification,
  onOpen,
}: {
  notification: Notification;
  onOpen: (notification: Notification) => void;
}) {
  const unread = notification.readAt === null;
  const { icon, tone } = EVENT_ICONS[notification.event];
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(notification)}
        className={cn(
          "flex min-h-16 w-full items-start gap-3 rounded-2xl p-3 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/40",
          unread && "bg-info-soft/40",
        )}
      >
        <IconTile icon={icon} tone={tone} variant="soft" />
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className={cn("text-sm", unread ? "font-bold" : "font-medium")}>
              {notification.subject}
            </span>
            {unread && (
              <span
                role="img"
                aria-label="Unread"
                className="mt-1.5 size-2.5 shrink-0 rounded-full bg-info"
              />
            )}
          </span>
          <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
            {notification.body}
          </span>
          <span className="mt-1 block text-[11px] text-muted-foreground">
            {timeAgo(notification.createdAt)}
          </span>
        </span>
      </button>
    </li>
  );
}
