"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/common/data-table";
import { StatusBadge } from "@/components/common/status-badge";
import type { Tenant } from "@/lib/api/types";
import { useTenants } from "../hooks/use-tenants";

const columns: ColumnDef<Tenant, unknown>[] = [
  {
    accessorKey: "fullName",
    header: "Tenant",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.fullName}</span>,
  },
  {
    accessorKey: "unitCode",
    header: "Unit",
    cell: ({ row }) => row.original.unitCode ?? <span className="text-muted-foreground">None</span>,
  },
  { accessorKey: "phone", header: "Phone" },
  { accessorKey: "email", header: "Email" },
  { accessorKey: "nationalId", header: "National ID" },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

export function TenantsTable() {
  const { data, isLoading } = useTenants();
  return (
    <DataTable
      columns={columns}
      data={data?.items ?? []}
      isLoading={isLoading}
      searchPlaceholder="Search by name, email or unit"
      filters={[
        {
          columnId: "status",
          label: "Status",
          options: [
            { label: "Active", value: "ACTIVE" },
            { label: "Notice given", value: "NOTICE" },
            { label: "Former", value: "FORMER" },
          ],
        },
      ]}
    />
  );
}
