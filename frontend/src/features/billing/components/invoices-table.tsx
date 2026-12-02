"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { MoneyText } from "@/components/common/money-text";
import { StatusBadge } from "@/components/common/status-badge";
import type { Invoice } from "@/lib/api/types";
import { useInvoices } from "../hooks/use-invoices";

const columns: ColumnDef<Invoice, unknown>[] = [
  {
    accessorKey: "number",
    header: "Invoice",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.number}</span>,
  },
  { accessorKey: "tenantName", header: "Tenant" },
  { accessorKey: "unitNo", header: "Unit" },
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
    accessorKey: "paidCents",
    header: "Paid",
    cell: ({ row }) => <MoneyText cents={row.original.paidCents} />,
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

export function InvoicesTable() {
  const { data, isLoading } = useInvoices();
  return (
    <DataTable
      columns={columns}
      data={data?.items ?? []}
      isLoading={isLoading}
      searchPlaceholder="Search by invoice, tenant or unit"
      filters={[
        {
          columnId: "status",
          label: "Status",
          options: [
            { label: "Draft", value: "DRAFT" },
            { label: "Sent", value: "SENT" },
            { label: "Partly paid", value: "PARTLY_PAID" },
            { label: "Paid", value: "PAID" },
            { label: "Overdue", value: "OVERDUE" },
            { label: "Void", value: "VOID" },
          ],
        },
      ]}
    />
  );
}
