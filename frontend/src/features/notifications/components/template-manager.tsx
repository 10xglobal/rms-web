"use client";

import { useMemo, useState } from "react";
import { Pencil } from "lucide-react";
import { IconTile } from "@/components/common/icon-tile";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { NotificationTemplate } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { useNotificationTemplates } from "../hooks/use-notifications";
import {
  CHANNEL_ICONS,
  CHANNEL_LABELS,
  EVENT_ICONS,
  EVENT_LABELS,
  groupTemplates,
} from "../lib/notifications";
import { TemplateEditor } from "./template-editor";

/**
 * Every message the system sends, one card per event with a button for each channel it is sent
 * on. Tapping a channel opens the editor with a live preview.
 */
export function TemplateManager() {
  const { user } = useAuth();
  const { data, isLoading } = useNotificationTemplates();
  const [editing, setEditing] = useState<NotificationTemplate | null>(null);
  const groups = useMemo(() => groupTemplates(data ?? []), [data]);
  const canEdit = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";

  if (isLoading) {
    return (
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-32 rounded-2xl" />
        ))}
      </div>
    );
  }

  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">
        Fields such as{" "}
        <code className="rounded bg-muted px-1 font-mono text-xs">{"{{tenant_name}}"}</code> are
        replaced with the tenant&apos;s own details when the message is sent.
        {!canEdit && " You can look at the wording but only a manager can change it."}
      </p>
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 lg:gap-4">
        {groups.map(({ event, templates }) => {
          const { icon, tone } = EVENT_ICONS[event];
          return (
            <li key={event}>
              <Card className="h-full p-4">
                <div className="flex items-center gap-3">
                  <IconTile icon={icon} tone={tone} variant="soft" />
                  <p className="min-w-0 flex-1 text-sm font-semibold text-navy-800">
                    {EVENT_LABELS[event]}
                  </p>
                </div>
                <ul className="mt-3 space-y-2">
                  {templates.map((t) => {
                    const ChannelIcon = CHANNEL_ICONS[t.channel];
                    return (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => setEditing(t)}
                          className={cn(
                            "flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-3 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/40",
                            !t.active && "opacity-60",
                          )}
                        >
                          <ChannelIcon className="size-4 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 flex-1 truncate">
                            {CHANNEL_LABELS[t.channel]}
                          </span>
                          {!t.active && <Badge tone="slate">Off</Badge>}
                          <Pencil
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span className="sr-only">{canEdit ? "Edit" : "View"} template</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </li>
          );
        })}
      </ul>
      <TemplateEditor template={editing} canEdit={canEdit} onClose={() => setEditing(null)} />
    </>
  );
}
