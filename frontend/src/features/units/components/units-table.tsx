"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { MoneyText } from "@/components/common/money-text";
import { DataTable } from "@/components/common/data-table";
import { StatusBadge } from "@/components/common/status-badge";
import type { Unit } from "@/lib/api/types";
import { useUnits } from "../hooks/use-units";

const columns: ColumnDef<Unit, unknown>[] = [
  {
    accessorKey: "code",
    header: "Unit",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.code}</span>,
  },
  { accessorKey: "block", header: "Block" },
  { accessorKey: "floor", header: "Floor" },
  { accessorKey: "bedrooms", header: "Bedrooms" },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "monthlyRentCents",
    header: "Monthly rent",
    cell: ({ row }) => <MoneyText cents={row.original.monthlyRentCents} />,
  },
];

export function UnitsTable() {
  const { data, isLoading } = useUnits();
  return (
    <DataTable
      columns={columns}
      data={data?.items ?? []}
      isLoading={isLoading}
      searchPlaceholder="Search by unit or block"
      filters={[
        {
          columnId: "status",
          label: "Status",
          options: [
            { label: "Occupied", value: "OCCUPIED" },
            { label: "Vacant", value: "VACANT" },
            { label: "Maintenance", value: "MAINTENANCE" },
            { label: "Reserved", value: "RESERVED" },
          ],
        },
      ]}
    />
  );
}
