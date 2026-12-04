"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type DataTableFilter } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { MoneyText } from "@/components/common/money-text";
import { StatusBadge } from "@/components/common/status-badge";
import { INSPECTION_STATUSES, INSPECTION_TYPES, type Inspection } from "@/lib/api";
import { INSPECTION_TYPE_SHORT } from "../lib/inspections";
import { useInspections } from "../hooks/use-inventory";

const columns: ColumnDef<Inspection, unknown>[] = [
  {
    accessorKey: "unitNo",
    header: "Unit",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.unitNo}</span>,
  },
  { accessorKey: "tenantName", header: "Tenant", meta: { card: "subtitle" } },
  {
    accessorKey: "type",
    header: "Type",
    cell: ({ row }) => INSPECTION_TYPE_SHORT[row.original.type],
  },
  {
    accessorKey: "date",
    header: "Date",
    cell: ({ row }) => <DateText value={row.original.date} />,
  },
  { accessorKey: "inspectorName", header: "Inspector" },
  {
    accessorKey: "status",
    header: "Status",
    meta: { card: "trailing" },
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "totalDeductionCents",
    header: "Deductions",
    cell: ({ row }) =>
      row.original.type === "MOVE_OUT" ? (
        <MoneyText cents={row.original.totalDeductionCents} />
      ) : (
        "-"
      ),
  },
];

/** Every inspection the viewer can see. Cards below md, a table from md. */
export function InspectionsList() {
  const router = useRouter();
  const { data, isLoading, isError, refetch } = useInspections();
  const filters = useMemo<DataTableFilter[]>(
    () => [
      {
        columnId: "type",
        label: "Type",
        options: INSPECTION_TYPES.map((t) => ({ label: INSPECTION_TYPE_SHORT[t], value: t })),
      },
      {
        columnId: "status",
        label: "Status",
        options: INSPECTION_STATUSES.map((s) => ({
          label: s === "IN_PROGRESS" ? "In progress" : s.charAt(0) + s.slice(1).toLowerCase(),
          value: s,
        })),
      },
    ],
    [],
  );
  return (
    <DataTable
      columns={columns}
      data={data?.items ?? []}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      searchPlaceholder="Search by unit, tenant or inspector"
      filters={filters}
      onRowClick={(inspection) => router.push(`/inventory/inspections/${inspection.id}`)}
      emptyTitle="No inspections yet"
      emptyDescription="Start a move-in inspection when a tenant receives the keys."
    />
  );
}
