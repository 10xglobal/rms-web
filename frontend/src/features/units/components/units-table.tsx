"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/common/data-table";
import { Fab } from "@/components/common/fab";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import type { Unit } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { useUnits } from "../hooks/use-units";
import { UNIT_TYPE_LABELS } from "../schemas/unit";
import { UnitFormDialog } from "./unit-form-dialog";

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
    cell: ({ row }) => UNIT_TYPE_LABELS[row.original.type],
  },
  { accessorKey: "floor", header: "Floor" },
  { accessorKey: "bedrooms", header: "Bedrooms", meta: { card: "hide" } },
  {
    accessorKey: "currentTenantName",
    header: "Tenant",
    cell: ({ row }) => row.original.currentTenantName ?? "Vacant",
    meta: { card: "subtitle" },
  },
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

export function UnitsView() {
  const router = useRouter();
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useUnits();
  const [creating, setCreating] = useState(false);
  const canWrite = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";

  return (
    <>
      <PageHeader
        title="Units"
        description="All units in the housing complex and their current status."
        actions={
          canWrite && (
            <Button className="hidden lg:inline-flex" onClick={() => setCreating(true)}>
              <Plus /> New unit
            </Button>
          )
        }
      />
      <DataTable
        columns={columns}
        data={data?.items ?? []}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        searchPlaceholder="Search by unit or tenant"
        onRowClick={(unit) => router.push(`/units/${unit.id}`)}
        filters={[
          {
            columnId: "status",
            label: "Status",
            options: [
              { label: "Occupied", value: "OCCUPIED" },
              { label: "Vacant", value: "VACANT" },
              { label: "Moving out", value: "MOVING_OUT" },
              { label: "Maintenance", value: "MAINTENANCE" },
            ],
          },
        ]}
      />
      {canWrite && (
        <>
          <Fab label="New unit" icon={Plus} onClick={() => setCreating(true)} />
          <UnitFormDialog open={creating} onOpenChange={setCreating} />
        </>
      )}
    </>
  );
}
