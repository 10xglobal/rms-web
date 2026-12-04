"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { MoneyText } from "@/components/common/money-text";
import { StatusBadge } from "@/components/common/status-badge";
import { ALL_ROWS, type Id, type LedgerEntry } from "@/lib/api";
import { useLeaseLedger } from "../hooks/use-leases";

const columns: ColumnDef<LedgerEntry, unknown>[] = [
  {
    accessorKey: "description",
    header: "Description",
    enableHiding: false,
    // The date sits under the description so the table stays narrow enough for tablets.
    cell: ({ row }) => (
      <span>
        <span className="font-medium">{row.original.description}</span>
        <DateText value={row.original.createdAt} className="block text-xs text-muted-foreground" />
      </span>
    ),
  },
  {
    accessorKey: "type",
    header: "Type",
    cell: ({ row }) => <StatusBadge status={row.original.type} />,
    meta: { card: "trailing" },
  },
  {
    accessorKey: "debitCents",
    header: "Charged",
    cell: ({ row }) =>
      row.original.debitCents > 0 ? <MoneyText cents={row.original.debitCents} /> : "-",
  },
  {
    accessorKey: "creditCents",
    header: "Paid",
    cell: ({ row }) =>
      row.original.creditCents > 0 ? <MoneyText cents={row.original.creditCents} /> : "-",
  },
  {
    accessorKey: "balanceAfterCents",
    header: "Balance",
    cell: ({ row }) => (
      <MoneyText cents={row.original.balanceAfterCents} className="font-semibold" />
    ),
  },
];

/** Ledger rows as a card list on phones and a table from md. Positive balance means the tenant owes. */
export function LedgerEntriesTable({
  entries,
  isLoading = false,
  isError = false,
  onRetry,
}: {
  entries: LedgerEntry[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}) {
  return (
    <DataTable
      columns={columns}
      data={entries}
      isLoading={isLoading}
      isError={isError}
      onRetry={onRetry}
      searchPlaceholder="Search the ledger"
      emptyTitle="No ledger entries yet"
      emptyDescription="Invoices, penalties and payments appear here."
      filters={[
        {
          columnId: "type",
          label: "Type",
          options: [
            { label: "Invoice", value: "INVOICE" },
            { label: "Payment", value: "PAYMENT" },
            { label: "Penalty", value: "PENALTY" },
            { label: "Waiver", value: "WAIVER" },
            { label: "Adjustment", value: "ADJUSTMENT" },
            { label: "Reversal", value: "REVERSAL" },
            { label: "Credit applied", value: "CREDIT_APPLIED" },
          ],
        },
      ]}
    />
  );
}

/** Append only ledger of one lease, newest entry first. */
export function LedgerTable({ leaseId }: { leaseId: Id }) {
  const { data, isLoading, isError, refetch } = useLeaseLedger(leaseId, ALL_ROWS);
  return (
    <LedgerEntriesTable
      entries={data?.items ?? []}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
    />
  );
}
