"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import type { Receipt } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { useReceipts } from "../hooks/use-payments";
import { METHOD_LABELS } from "../lib/labels";

const columns: ColumnDef<Receipt, unknown>[] = [
  {
    accessorKey: "number",
    header: "Receipt",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.number}</span>,
  },
  { accessorKey: "tenantName", header: "Tenant", meta: { card: "subtitle" } },
  { accessorKey: "unitNo", header: "Unit" },
  {
    accessorKey: "amountCents",
    header: "Amount",
    meta: { card: "trailing" },
    cell: ({ row }) => <MoneyText cents={row.original.amountCents} className="font-semibold" />,
  },
  {
    accessorKey: "method",
    header: "Method",
    cell: ({ row }) => METHOD_LABELS[row.original.method],
  },
  {
    accessorKey: "issuedAt",
    header: "Issued",
    cell: ({ row }) => <DateText value={row.original.issuedAt} />,
  },
];

export function ReceiptsView() {
  const router = useRouter();
  const invalidate = useInvalidate();
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useReceipts();
  const items = useMemo(() => data?.items ?? [], [data]);

  return (
    <PullToRefresh onRefresh={() => invalidate("receipts")}>
      <PageHeader
        title={user?.role === "TENANT" ? "My receipts" : "Receipts"}
        description="Receipts issued for received payments. Open one to print it."
      />
      <DataTable
        columns={columns}
        data={items}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        searchPlaceholder="Search by receipt, tenant or unit"
        filters={[
          {
            columnId: "method",
            label: "Method",
            options: Object.entries(METHOD_LABELS).map(([value, label]) => ({ value, label })),
          },
        ]}
        onRowClick={(r) => router.push(`/billing/receipts/${r.id}`)}
        emptyTitle="No receipts yet"
        emptyDescription="A receipt is issued every time a payment is recorded."
      />
    </PullToRefresh>
  );
}
