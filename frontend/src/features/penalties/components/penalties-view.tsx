"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { ShieldAlert, ShieldCheck, ShieldOff } from "lucide-react";
import { DataTable } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Penalty } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { usePenalties } from "../hooks/use-penalties";
import {
  canWaive,
  penaltyOutstanding,
  summarizeByInvoice,
  type InvoicePenaltySummary,
} from "../lib/summary";
import { PenaltyAccrualList } from "./penalty-accrual-list";
import { PenaltyRulesCard } from "./penalty-example";
import { WaivePenaltyDialog } from "./waive-penalty-dialog";

const STATUS_FILTER = {
  columnId: "status",
  label: "Status",
  options: [
    { label: "Accrued", value: "ACCRUED" },
    { label: "Partly paid", value: "PARTLY_PAID" },
    { label: "Paid", value: "PAID" },
    { label: "Waived", value: "WAIVED" },
  ],
};

const invoiceColumns: ColumnDef<InvoicePenaltySummary, unknown>[] = [
  {
    accessorKey: "invoiceNumber",
    header: "Invoice",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.invoiceNumber}</span>,
  },
  { accessorKey: "tenantName", header: "Tenant", meta: { card: "subtitle" } },
  { accessorKey: "unitNo", header: "Unit" },
  { accessorKey: "days", header: "Days charged" },
  {
    accessorKey: "chargedCents",
    header: "Charged",
    cell: ({ row }) => <MoneyText cents={row.original.chargedCents} />,
  },
  {
    accessorKey: "outstandingCents",
    header: "Outstanding",
    cell: ({ row }) => (
      <MoneyText
        cents={row.original.outstandingCents}
        className={
          row.original.outstandingCents > 0 ? "font-semibold text-danger-strong" : undefined
        }
      />
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

function penaltyColumns(
  canWaiveRows: boolean,
  onWaive: (penalty: Penalty) => void,
): ColumnDef<Penalty, unknown>[] {
  return [
    {
      accessorKey: "date",
      header: "Charged on",
      enableHiding: false,
      cell: ({ row }) => <DateText value={row.original.date} className="font-semibold" />,
    },
    {
      accessorKey: "invoiceNumber",
      header: "Invoice",
      meta: { card: "subtitle" },
    },
    { accessorKey: "tenantName", header: "Tenant" },
    { accessorKey: "unitNo", header: "Unit" },
    {
      accessorKey: "amountCents",
      header: "Amount",
      cell: ({ row }) => <MoneyText cents={row.original.amountCents} />,
    },
    {
      id: "outstanding",
      header: "Outstanding",
      accessorFn: (p) => penaltyOutstanding(p),
      cell: ({ row }) => <MoneyText cents={penaltyOutstanding(row.original)} />,
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    ...(canWaiveRows
      ? [
          {
            id: "actions",
            header: "",
            enableSorting: false,
            enableHiding: false,
            meta: { card: "hide" },
            cell: ({ row }) =>
              canWaive(row.original) ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={(e) => {
                    e.stopPropagation();
                    onWaive(row.original);
                  }}
                >
                  Waive
                </Button>
              ) : null,
          } satisfies ColumnDef<Penalty, unknown>,
        ]
      : []),
  ];
}

export function PenaltiesView() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  const { data, isLoading, isError, refetch } = usePenalties();
  const penalties = useMemo(() => data?.items ?? [], [data]);
  const byInvoice = useMemo(() => summarizeByInvoice(penalties), [penalties]);
  const [historyInvoice, setHistoryInvoice] = useState<InvoicePenaltySummary | null>(null);
  const [waiving, setWaiving] = useState<Penalty | null>(null);
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const columns = useMemo(() => penaltyColumns(isSuperAdmin, setWaiving), [isSuperAdmin]);

  const totals = byInvoice.reduce(
    (t, s) => ({
      outstanding: t.outstanding + s.outstandingCents,
      waived: t.waived + s.waivedCents,
      collected: t.collected + s.paidCents,
    }),
    { outstanding: 0, waived: 0, collected: 0 },
  );

  return (
    <PullToRefresh onRefresh={() => invalidate("penalties")}>
      <PageHeader
        title="Penalties"
        description="Late payment penalties accrue daily on overdue invoices."
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
        <KpiCard
          label="Outstanding"
          value={<MoneyText cents={totals.outstanding} />}
          icon={ShieldAlert}
          tone="red"
          className="col-span-2 lg:col-span-1"
        />
        <KpiCard
          label="Collected"
          value={<MoneyText cents={totals.collected} />}
          icon={ShieldCheck}
          tone="green"
        />
        <KpiCard
          label="Waived"
          value={<MoneyText cents={totals.waived} />}
          icon={ShieldOff}
          tone="purple"
        />
      </div>
      <PenaltyRulesCard />

      <Tabs defaultValue="invoices">
        <TabsList>
          <TabsTrigger value="invoices">By invoice</TabsTrigger>
          <TabsTrigger value="all">All penalties</TabsTrigger>
        </TabsList>
        <TabsContent value="invoices" className="pt-4">
          <DataTable
            columns={invoiceColumns}
            data={byInvoice}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => void refetch()}
            searchPlaceholder="Search by invoice, tenant or unit"
            filters={[STATUS_FILTER]}
            onRowClick={setHistoryInvoice}
            emptyTitle="No penalties"
            emptyDescription="Penalties appear here when an invoice stays unpaid past its grace period."
          />
        </TabsContent>
        <TabsContent value="all" className="pt-4">
          <DataTable
            columns={columns}
            data={penalties}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => void refetch()}
            searchPlaceholder="Search by invoice, tenant or unit"
            filters={[STATUS_FILTER]}
            onRowClick={(p) =>
              setHistoryInvoice(byInvoice.find((s) => s.invoiceId === p.invoiceId) ?? null)
            }
            emptyTitle="No penalties"
          />
        </TabsContent>
      </Tabs>

      <Dialog
        open={historyInvoice !== null}
        onOpenChange={(next) => !next && setHistoryInvoice(null)}
      >
        <DialogContent className="md:max-w-xl">
          <DialogHeader>
            <DialogTitle>Penalties on {historyInvoice?.invoiceNumber}</DialogTitle>
            <DialogDescription>
              {historyInvoice?.tenantName}, unit {historyInvoice?.unitNo}. One penalty is charged
              for each overdue day.
            </DialogDescription>
          </DialogHeader>
          {historyInvoice && <PenaltyAccrualList invoiceId={historyInvoice.invoiceId} />}
          {historyInvoice && (
            <Button asChild variant="outline">
              <Link href={`/billing/invoices/${historyInvoice.invoiceId}`}>Open invoice</Link>
            </Button>
          )}
        </DialogContent>
      </Dialog>
      <WaivePenaltyDialog penalty={waiving} onClose={() => setWaiving(null)} />
    </PullToRefresh>
  );
}
