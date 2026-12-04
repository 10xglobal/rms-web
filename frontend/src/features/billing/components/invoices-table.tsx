"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { FilePlus2 } from "lucide-react";
import { DataTable, type DataTableFilter } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { Fab } from "@/components/common/fab";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import type { Invoice } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { useInvoices } from "../hooks/use-invoices";
import { INVOICE_TYPE_LABELS, formatPeriod } from "../lib/labels";
import { CreateInvoiceDialog } from "./create-invoice-dialog";

const invoiceColumns: ColumnDef<Invoice, unknown>[] = [
  {
    accessorKey: "number",
    header: "Invoice",
    enableHiding: false,
    cell: ({ row }) => (
      <span className="font-semibold whitespace-nowrap">{row.original.number}</span>
    ),
  },
  {
    id: "tenantName",
    header: "Tenant",
    // Search text includes the unit; the tenant filter compares the name only.
    accessorFn: (i) => `${i.tenantName} ${i.unitNo}`,
    filterFn: (row, _id, value) => row.original.tenantName === value,
    meta: { card: "subtitle" },
    cell: ({ row }) => (
      <span>
        {row.original.tenantName}
        <span className="block text-xs text-muted-foreground">Unit {row.original.unitNo}</span>
      </span>
    ),
  },
  {
    accessorKey: "type",
    header: "Type",
    cell: ({ row }) => INVOICE_TYPE_LABELS[row.original.type],
  },
  {
    accessorKey: "period",
    header: "Period",
    cell: ({ row }) => formatPeriod(row.original.period),
  },
  {
    accessorKey: "dueDate",
    header: "Due date",
    cell: ({ row }) => <DateText value={row.original.dueDate} />,
  },
  {
    accessorKey: "amountCents",
    header: "Amount",
    cell: ({ row }) => <MoneyText cents={row.original.amountCents} />,
  },
  {
    accessorKey: "balanceCents",
    header: "Balance",
    cell: ({ row }) => (
      <MoneyText
        cents={row.original.balanceCents}
        className={row.original.balanceCents > 0 ? "font-semibold" : undefined}
      />
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

const STATUS_OPTIONS = [
  { label: "Draft", value: "DRAFT" },
  { label: "Sent", value: "SENT" },
  { label: "Partly paid", value: "PARTLY_PAID" },
  { label: "Paid", value: "PAID" },
  { label: "Overdue", value: "OVERDUE" },
  { label: "Void", value: "VOID" },
];

/** Status, type, period and tenant filters. Period and tenant options come from the data. */
export function useInvoiceFilters(invoices: readonly Invoice[]): DataTableFilter[] {
  return useMemo(() => {
    const periods = [...new Set(invoices.flatMap((i) => (i.period ? [i.period] : [])))]
      .sort()
      .reverse();
    const tenants = [...new Set(invoices.map((i) => i.tenantName))].sort();
    return [
      { columnId: "status", label: "Status", options: STATUS_OPTIONS },
      {
        columnId: "type",
        label: "Type",
        options: Object.entries(INVOICE_TYPE_LABELS).map(([value, label]) => ({ value, label })),
      },
      {
        columnId: "period",
        label: "Period",
        options: periods.map((value) => ({ value, label: formatPeriod(value) })),
      },
      {
        columnId: "tenantName",
        label: "Tenant",
        options: tenants.map((t) => ({ value: t, label: t })),
      },
    ];
  }, [invoices]);
}

function InvoicesContent() {
  const router = useRouter();
  const params = useSearchParams();
  const invalidate = useInvalidate();
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useInvoices();
  const items = useMemo(() => data?.items ?? [], [data]);
  const filters = useInvoiceFilters(items);
  const canCreate = user?.role === "SUPER_ADMIN" || user?.role === "ACCOUNTANT";
  const isTenant = user?.role === "TENANT";

  return (
    <PullToRefresh onRefresh={() => invalidate("invoices")}>
      <PageHeader
        title={isTenant ? "My invoices" : "Invoices"}
        description="Rent, maintenance and penalty invoices with their payment status."
        actions={
          canCreate && (
            <Button asChild className="hidden lg:inline-flex">
              <Link href="/billing/invoices?new=1">
                <FilePlus2 /> New invoice
              </Link>
            </Button>
          )
        }
      />
      <DataTable
        columns={invoiceColumns}
        data={items}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        searchPlaceholder="Search by invoice, tenant or unit"
        filters={filters}
        onRowClick={(invoice) => router.push(`/billing/invoices/${invoice.id}`)}
        emptyTitle="No invoices found"
      />
      {canCreate && <Fab label="New invoice" icon={FilePlus2} href="/billing/invoices?new=1" />}
      {canCreate && (
        <CreateInvoiceDialog
          open={params.get("new") === "1"}
          initialLeaseId={params.get("leaseId") ?? undefined}
          onClose={() => router.replace("/billing/invoices", { scroll: false })}
          onCreated={(invoice) => router.push(`/billing/invoices/${invoice.id}`)}
        />
      )}
    </PullToRefresh>
  );
}

/** The `?new=1` parameter opens the create dialog, so the content sits inside Suspense. */
export function InvoicesView() {
  return (
    <Suspense fallback={null}>
      <InvoicesContent />
    </Suspense>
  );
}
