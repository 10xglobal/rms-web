"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowRight, FileText } from "lucide-react";
import { DataTable } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { rentRevisionsApi, type RentRevision } from "@/lib/api";
import { useInvalidate } from "@/lib/query/invalidate";
import { formatDate, toIsoDate } from "@/lib/utils";
import { useLeases, useRentRevisions } from "@/features/leases/hooks/use-leases";
import { useBillingSettings } from "@/features/settings/hooks/use-settings";
import { upcomingRevisions, type UpcomingRevision } from "../lib/revisions";
import { PdfButtons } from "./pdf-buttons";

const WINDOW_DAYS = 60;

const upcomingColumns: ColumnDef<UpcomingRevision, unknown>[] = [
  {
    id: "tenantName",
    header: "Tenant",
    enableHiding: false,
    accessorFn: (r) => r.lease.tenantName,
    cell: ({ row }) => <span className="font-semibold">{row.original.lease.tenantName}</span>,
  },
  {
    id: "unitNo",
    header: "Unit",
    accessorFn: (r) => r.lease.unitNo,
    meta: { card: "subtitle", cardLabel: "Unit" },
    cell: ({ row }) => `Unit ${row.original.lease.unitNo}`,
  },
  {
    id: "effectiveDate",
    header: "Effective",
    accessorFn: (r) => r.effectiveDate,
    cell: ({ row }) => (
      <span>
        <DateText value={row.original.effectiveDate} />
        <span className="block text-xs text-muted-foreground">
          {row.original.daysAway === 0 ? "Today" : `In ${row.original.daysAway} days`}
        </span>
      </span>
    ),
  },
  {
    id: "rent",
    header: "Rent change",
    enableSorting: false,
    cell: ({ row }) => (
      <span className="flex flex-wrap items-center gap-x-2">
        <MoneyText cents={row.original.oldRentCents} className="text-muted-foreground" />
        <ArrowRight className="size-3.5 text-muted-foreground" aria-label="to" />
        <MoneyText cents={row.original.newRentCents} className="font-semibold" />
      </span>
    ),
  },
  {
    id: "rate",
    header: "Increase",
    accessorFn: (r) => r.rateBps,
    meta: { card: "trailing" },
    cell: ({ row }) => <Badge tone="amber">+{(row.original.rateBps / 100).toFixed(2)}%</Badge>,
  },
];

/** The notice text the tenant will get. A preview only, the server generates the real PDF. */
function NoticeLetter({ revision }: { revision: UpcomingRevision }) {
  const { lease } = revision;
  const increase = revision.newRentCents - revision.oldRentCents;
  return (
    <article
      aria-label="Rent revision notice"
      className="space-y-3 rounded-xl border bg-white p-4 text-sm leading-relaxed text-navy-900"
    >
      <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
        Notice of rent revision
      </p>
      <p>Dear {lease.tenantName},</p>
      <p>
        In line with your lease agreement for unit {lease.unitNo}, the monthly rent will be revised
        on <strong>{formatDate(revision.effectiveDate)}</strong>, the anniversary of your lease.
      </p>
      <dl className="grid grid-cols-2 gap-3 rounded-lg bg-muted p-3">
        <div>
          <dt className="text-xs text-muted-foreground">Current rent</dt>
          <dd className="font-semibold">
            <MoneyText cents={revision.oldRentCents} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">New rent</dt>
          <dd className="font-semibold">
            <MoneyText cents={revision.newRentCents} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Increase</dt>
          <dd className="font-semibold">
            +{(revision.rateBps / 100).toFixed(2)}% (<MoneyText cents={increase} /> a month)
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Applies to</dt>
          <dd className="font-semibold">Invoices issued from that date</dd>
        </div>
      </dl>
      <p>Please contact the management office if you have any questions about this revision.</p>
      <p>
        Yours sincerely,
        <br />
        Property Management
      </p>
    </article>
  );
}

const appliedColumns: ColumnDef<RentRevision, unknown>[] = [
  {
    accessorKey: "tenantName",
    header: "Tenant",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.tenantName}</span>,
  },
  {
    accessorKey: "unitNo",
    header: "Unit",
    meta: { card: "subtitle" },
    cell: ({ row }) => `Unit ${row.original.unitNo}`,
  },
  {
    accessorKey: "effectiveDate",
    header: "Effective",
    cell: ({ row }) => <DateText value={row.original.effectiveDate} />,
  },
  {
    id: "rent",
    header: "Rent change",
    enableSorting: false,
    cell: ({ row }) => (
      <span className="flex flex-wrap items-center gap-x-2">
        <MoneyText cents={row.original.oldRentCents} className="text-muted-foreground" />
        <ArrowRight className="size-3.5 text-muted-foreground" aria-label="to" />
        <MoneyText cents={row.original.newRentCents} className="font-semibold" />
      </span>
    ),
  },
  {
    id: "notice",
    header: "Notice",
    enableSorting: false,
    cell: ({ row }) => (
      <Badge tone={row.original.noticeSentAt ? "green" : "orange"}>
        {row.original.noticeSentAt ? "Sent" : "Not sent"}
      </Badge>
    ),
  },
  {
    id: "pdf",
    header: "Notice PDF",
    enableSorting: false,
    meta: { cardLabel: "Notice PDF" },
    cell: ({ row }) => (
      <span className="flex flex-wrap gap-2">
        <PdfButtons load={() => rentRevisionsApi.noticePdf(row.original.id)} />
      </span>
    ),
  },
];

export function RentRevisionsView() {
  const invalidate = useInvalidate();
  const today = toIsoDate(new Date());
  const leases = useLeases();
  const settings = useBillingSettings();
  const applied = useRentRevisions();
  const [preview, setPreview] = useState<UpcomingRevision | null>(null);

  const upcoming = useMemo(
    () =>
      upcomingRevisions(
        leases.data?.items ?? [],
        today,
        WINDOW_DAYS,
        settings.data?.rentIncreaseBps ?? 1000,
      ),
    [leases.data, settings.data, today],
  );
  const appliedItems = useMemo(
    () =>
      [...(applied.data?.items ?? [])].sort((a, b) =>
        b.effectiveDate.localeCompare(a.effectiveDate),
      ),
    [applied.data],
  );
  const extraMonthly = upcoming.reduce((sum, r) => sum + (r.newRentCents - r.oldRentCents), 0);

  return (
    <PullToRefresh onRefresh={() => invalidate("leases", "rent-revisions")}>
      <PageHeader
        title="Rent revisions"
        description={`Annual rent increases applying in the next ${WINDOW_DAYS} days.`}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:gap-4">
        <KpiCard label="Upcoming revisions" value={upcoming.length} icon={FileText} tone="amber" />
        <KpiCard
          label="Extra rent per month"
          value={<MoneyText cents={extraMonthly} />}
          icon={FileText}
          tone="green"
        />
      </div>

      <Tabs defaultValue="upcoming">
        <TabsList>
          <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
          <TabsTrigger value="applied">Applied</TabsTrigger>
        </TabsList>
        <TabsContent value="upcoming" className="pt-4">
          <DataTable
            columns={upcomingColumns}
            data={upcoming}
            isLoading={leases.isLoading || settings.isLoading}
            isError={leases.isError || settings.isError}
            onRetry={() => {
              void leases.refetch();
              void settings.refetch();
            }}
            searchPlaceholder="Search by tenant or unit"
            onRowClick={setPreview}
            emptyTitle="No revisions coming up"
            emptyDescription={`No lease has an anniversary in the next ${WINDOW_DAYS} days.`}
          />
          <p className="mt-3 text-xs text-muted-foreground">Tap a row to preview the notice.</p>
        </TabsContent>
        <TabsContent value="applied" className="pt-4">
          <DataTable
            columns={appliedColumns}
            data={appliedItems}
            isLoading={applied.isLoading}
            isError={applied.isError}
            onRetry={() => void applied.refetch()}
            searchPlaceholder="Search by tenant or unit"
            emptyTitle="No revisions applied yet"
          />
        </TabsContent>
      </Tabs>

      <Dialog open={preview !== null} onOpenChange={(next) => !next && setPreview(null)}>
        <DialogContent className="md:max-w-lg">
          <DialogHeader>
            <DialogTitle>Revision notice preview</DialogTitle>
            <DialogDescription>
              This is how the notice reads. The PDF is generated when the revision is applied.
            </DialogDescription>
          </DialogHeader>
          {preview && <NoticeLetter revision={preview} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PullToRefresh>
  );
}
