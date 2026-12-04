"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/common/data-table";
import { Fab } from "@/components/common/fab";
import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import type { Tenant } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { useTenants } from "../hooks/use-tenants";

const columns: ColumnDef<Tenant, unknown>[] = [
  {
    accessorKey: "fullName",
    header: "Tenant",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.fullName}</span>,
  },
  {
    accessorKey: "currentUnitNo",
    header: "Unit",
    cell: ({ row }) => row.original.currentUnitNo ?? "No unit",
    meta: { card: "subtitle" },
  },
  { accessorKey: "phone", header: "Phone" },
  { accessorKey: "email", header: "Email" },
  { accessorKey: "idNumber", header: "ID number", meta: { card: "hide" } },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

export function TenantsView() {
  const router = useRouter();
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useTenants();
  const canWrite = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";

  return (
    <>
      <PageHeader
        title="Tenants"
        description="Current and former tenants."
        actions={
          canWrite && (
            <Button asChild className="hidden lg:inline-flex">
              <Link href="/tenants/new">
                <UserPlus /> New tenant
              </Link>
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
        searchPlaceholder="Search by name, ID, phone or unit"
        onRowClick={(tenant) => router.push(`/tenants/${tenant.id}`)}
        filters={[
          {
            columnId: "status",
            label: "Status",
            options: [
              { label: "Active", value: "ACTIVE" },
              { label: "Prospect", value: "PROSPECT" },
              { label: "Former", value: "FORMER" },
            ],
          },
        ]}
      />
      {canWrite && <Fab label="New tenant" icon={UserPlus} href="/tenants/new" />}
    </>
  );
}
