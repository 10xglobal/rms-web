"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { HandCoins } from "lucide-react";
import { DataTable } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { Fab } from "@/components/common/fab";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { StatusBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Payment } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { usePayments } from "../hooks/use-payments";
import { METHOD_LABELS } from "../lib/labels";
import { RecordPaymentFlow } from "./record-payment-flow";

const columns: ColumnDef<Payment, unknown>[] = [
  {
    accessorKey: "amountCents",
    header: "Amount",
    enableHiding: false,
    cell: ({ row }) => <MoneyText cents={row.original.amountCents} className="font-semibold" />,
  },
  { accessorKey: "tenantName", header: "Tenant", meta: { card: "subtitle" } },
  { accessorKey: "unitNo", header: "Unit" },
  {
    accessorKey: "method",
    header: "Method",
    cell: ({ row }) => METHOD_LABELS[row.original.method],
  },
  {
    accessorKey: "paidAt",
    header: "Date",
    cell: ({ row }) => <DateText value={row.original.paidAt} />,
  },
  {
    accessorKey: "reference",
    header: "Reference",
    cell: ({ row }) => row.original.reference ?? "-",
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) =>
      row.original.status === "REVERSED" ? <StatusBadge status="REVERSED" /> : "-",
  },
  {
    accessorKey: "unallocatedCents",
    header: "Credit",
    cell: ({ row }) =>
      row.original.unallocatedCents > 0 ? (
        <Badge tone="blue">
          <MoneyText cents={row.original.unallocatedCents} />
        </Badge>
      ) : (
        "-"
      ),
  },
];

const METHOD_FILTER = {
  columnId: "method",
  label: "Method",
  options: Object.entries(METHOD_LABELS).map(([value, label]) => ({ value, label })),
};

function PaymentsContent() {
  const router = useRouter();
  const params = useSearchParams();
  const invalidate = useInvalidate();
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = usePayments();
  const items = useMemo(() => data?.items ?? [], [data]);
  const canRecord = user?.role === "SUPER_ADMIN" || user?.role === "ACCOUNTANT";
  const isTenant = user?.role === "TENANT";
  const flowOpen = canRecord && params.get("new") === "1";

  return (
    <PullToRefresh onRefresh={() => invalidate("payments")}>
      <PageHeader
        title={isTenant ? "My payments" : "Payments"}
        description="Payments received, with the method and reference."
        actions={
          canRecord && (
            <Button asChild className="hidden lg:inline-flex">
              <Link href="/billing/payments?new=1">
                <HandCoins /> Record payment
              </Link>
            </Button>
          )
        }
      />
      <DataTable
        columns={columns}
        data={items}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        searchPlaceholder="Search by tenant, unit or reference"
        filters={[METHOD_FILTER]}
        onRowClick={(p) => p.receiptId && router.push(`/billing/receipts/${p.receiptId}`)}
        emptyTitle="No payments found"
        emptyDescription="Recorded payments appear here."
      />
      {canRecord && <Fab label="Record payment" icon={HandCoins} href="/billing/payments?new=1" />}
      {canRecord && (
        <RecordPaymentFlow
          open={flowOpen}
          initial={{
            leaseId: params.get("leaseId") ?? undefined,
            tenantId: params.get("tenantId") ?? undefined,
            invoiceId: params.get("invoiceId") ?? undefined,
          }}
          onClose={() => router.replace("/billing/payments", { scroll: false })}
          onViewReceipt={(id) => router.push(`/billing/receipts/${id}`)}
        />
      )}
    </PullToRefresh>
  );
}

/** The `?new=1` parameter opens Record Payment, so the content sits inside Suspense. */
export function PaymentsView() {
  return (
    <Suspense fallback={null}>
      <PaymentsContent />
    </Suspense>
  );
}
