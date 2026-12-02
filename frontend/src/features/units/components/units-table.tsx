"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { MoneyText } from "@/components/common/money-text";
import { DataTable } from "@/components/common/data-table";
import { StatusBadge } from "@/components/common/status-badge";
import type { Unit, UnitType } from "@/lib/api/types";
import { useUnits } from "../hooks/use-units";

const TYPE_LABELS: Record<UnitType, string> = {
  STUDIO: "Studio",
  ONE_BED: "1 bedroom",
  TWO_BED: "2 bedroom",
  THREE_BED: "3 bedroom",
};

const columns: ColumnDef<Unit, unknown>[] = [
  {
    accessorKey: "unitNo",
    header: "Unit",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.unitNo}</span>,
  },
  {
    accessorKey: "type",
    header: "Type",
    cell: ({ row }) => TYPE_LABELS[row.original.type],
  },
  { accessorKey: "floor", header: "Floor" },
  { accessorKey: "bedrooms", header: "Bedrooms" },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "baseRentCents",
    header: "Monthly rent",
    cell: ({ row }) => <MoneyText cents={row.original.baseRentCents} />,
  },
];

export function UnitsTable() {
  const { data, isLoading } = useUnits();
  return (
    <DataTable
      columns={columns}
      data={data?.items ?? []}
      isLoading={isLoading}
      searchPlaceholder="Search by unit or tenant"
      filters={[
        {
          columnId: "status",
          label: "Status",
          options: [
            { label: "Occupied", value: "OCCUPIED" },
            { label: "Vacant", value: "VACANT" },
            { label: "Maintenance", value: "MAINTENANCE" },
          ],
        },
      ]}
    />
  );
}
