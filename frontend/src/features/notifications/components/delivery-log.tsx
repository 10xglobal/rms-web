"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type DataTableFilter } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { IconTile } from "@/components/common/icon-tile";
import { StatusBadge } from "@/components/common/status-badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NOTIFICATION_STATUSES, type Notification } from "@/lib/api";
import { useNotifications } from "../hooks/use-notifications";
import { CHANNEL_ICONS, CHANNEL_LABELS, CHANNEL_TONES, EVENT_LABELS } from "../lib/notifications";

const DELIVERY_CHANNELS = ["EMAIL", "SMS", "WHATSAPP"] as const;

const columns: ColumnDef<Notification, unknown>[] = [
  {
    accessorKey: "recipient",
    header: "Recipient",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.recipient}</span>,
  },
  {
    accessorKey: "event",
    header: "Message",
    meta: { card: "subtitle" },
    cell: ({ row }) => EVENT_LABELS[row.original.event],
  },
  {
    accessorKey: "channel",
    header: "Channel",
    cell: ({ row }) => {
      const channel = row.original.channel;
      return (
        <span className="inline-flex items-center gap-2">
          <IconTile
            icon={CHANNEL_ICONS[channel]}
            tone={CHANNEL_TONES[channel]}
            variant="soft"
            size="sm"
          />
          {CHANNEL_LABELS[channel]}
        </span>
      );
    },
  },
  {
    accessorKey: "createdAt",
    header: "Sent",
    cell: ({ row }) => <DateText value={row.original.createdAt} withTime />,
  },
  {
    accessorKey: "status",
    header: "Status",
    meta: { card: "trailing" },
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

/** Every email, SMS and WhatsApp message the system has sent. Cards below md, a table from md. */
export function DeliveryLog() {
  const { data, isLoading, isError, refetch } = useNotifications();
  const [selected, setSelected] = useState<Notification | null>(null);
  const rows = useMemo(() => (data?.items ?? []).filter((n) => n.channel !== "IN_APP"), [data]);
  const filters = useMemo<DataTableFilter[]>(
    () => [
      {
        columnId: "channel",
        label: "Channel",
        options: DELIVERY_CHANNELS.map((c) => ({ label: CHANNEL_LABELS[c], value: c })),
      },
      {
        columnId: "status",
        label: "Status",
        options: NOTIFICATION_STATUSES.map((s) => ({
          label: s.charAt(0) + s.slice(1).toLowerCase(),
          value: s,
        })),
      },
    ],
    [],
  );

  return (
    <>
      <DataTable
        columns={columns}
        data={rows}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        searchPlaceholder="Search by recipient or message"
        filters={filters}
        onRowClick={setSelected}
        emptyTitle="Nothing sent yet"
        emptyDescription="Reminders and notices appear here once they are sent."
      />
      <Dialog open={selected !== null} onOpenChange={(next) => !next && setSelected(null)}>
        <DialogContent className="md:max-w-lg">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.subject || EVENT_LABELS[selected.event]}</DialogTitle>
                <DialogDescription>
                  {CHANNEL_LABELS[selected.channel]} to {selected.recipient}
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <StatusBadge status={selected.status} />
                <DateText value={selected.createdAt} withTime className="text-muted-foreground" />
              </div>
              <p className="rounded-2xl bg-muted p-4 text-sm leading-6 whitespace-pre-wrap">
                {selected.body}
              </p>
              {selected.failureReason && (
                <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-strong">
                  Failed: {selected.failureReason}
                </p>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
