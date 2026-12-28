"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FilePlus2 } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { Fab } from "@/components/common/fab";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { TONES } from "@/components/ui/tones";
import type { Lease } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { useLeases } from "../hooks/use-leases";
import {
  EXPIRY_FILTER_OPTIONS,
  expiryLabel,
  expiryTone,
  leaseDisplayStatus,
  matchesExpiryFilter,
} from "../lib/expiry";
import { LeaseWizard } from "./lease-wizard";
import { MissingAgreementFlag } from "./missing-agreement-flag";

/** Columns shared by the lease list and the tenant detail tab. */
export function leaseColumns({ showTenant = true }: { showTenant?: boolean } = {}) {
  const columns: ColumnDef<Lease, unknown>[] = [
    {
      accessorKey: "unitNo",
      header: "Unit",
      enableHiding: false,
      cell: ({ row }) => <span className="font-semibold">{row.original.unitNo}</span>,
    },
    ...(showTenant
      ? ([{ accessorKey: "tenantName", header: "Tenant", meta: { card: "subtitle" } }] as ColumnDef<
          Lease,
          unknown
        >[])
      : []),
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => <StatusBadge status={leaseDisplayStatus(row.original)} />,
    },
    {
      id: "expiry",
      header: "Expiry",
      accessorFn: (lease) => lease.daysToExpiry,
      filterFn: (row, _id, value: string) => matchesExpiryFilter(row.original, value),
      cell: ({ row }) => {
        const lease = row.original;
        if (lease.status !== "ACTIVE" && lease.status !== "EXPIRED") return "-";
        return (
          <span className={cn("font-medium", TONES[expiryTone(lease.daysToExpiry)].text)}>
            {expiryLabel(lease.daysToExpiry)}
          </span>
        );
      },
    },
    {
      id: "agreement",
      header: "Agreement",
      accessorFn: (lease) => (lease.hasAgreement ? "on-file" : "missing"),
      cell: ({ row }) =>
        row.original.hasAgreement ? (
          <span className="text-muted-foreground">On file</span>
        ) : (
          <MissingAgreementFlag lease={row.original} />
        ),
    },
    {
      accessorKey: "startDate",
      header: "Start",
      cell: ({ row }) => <DateText value={row.original.startDate} />,
      meta: { card: "hide" },
    },
    {
      accessorKey: "endDate",
      header: "End",
      cell: ({ row }) => <DateText value={row.original.endDate} />,
    },
    {
      accessorKey: "monthlyRentCents",
      header: "Monthly rent",
      cell: ({ row }) => <MoneyText cents={row.original.monthlyRentCents} />,
    },
  ];
  return columns;
}

const COLUMNS = leaseColumns();

const FILTERS = [
  {
    columnId: "status",
    label: "Status",
    options: [
      { label: "Active", value: "ACTIVE" },
      { label: "Moving out", value: "MOVE_OUT" },
      { label: "Expired", value: "EXPIRED" },
      { label: "Closed", value: "CLOSED" },
    ],
  },
  { columnId: "expiry", label: "Expiry", options: EXPIRY_FILTER_OPTIONS },
];

function LeasesContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useLeases();
  const canWrite = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";
  const wizardOpen = canWrite && params.get("new") === "1";
  const isTenant = user?.role === "TENANT";

  return (
    <>
      <PageHeader
        title={isTenant ? "My lease" : "Leases"}
        description={isTenant ? "Your rental agreement." : "Rental agreements, terms and renewals."}
        actions={
          canWrite && (
            <Button asChild className="hidden lg:inline-flex">
              <Link href="/leases?new=1">
                <FilePlus2 /> New lease
              </Link>
            </Button>
          )
        }
      />
      <DataTable
        columns={COLUMNS}
        data={data?.items ?? []}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        searchPlaceholder="Search by unit or tenant"
        onRowClick={(lease) => router.push(`/leases/${lease.id}`)}
        filters={FILTERS}
        emptyTitle="No leases found"
        emptyDescription="Try changing the search or filters."
      />
      {canWrite && <Fab label="New lease" icon={FilePlus2} href="/leases?new=1" />}
      {canWrite && (
        <LeaseWizard
          open={wizardOpen}
          initialUnitId={params.get("unitId") ?? undefined}
          initialTenantId={params.get("tenantId") ?? undefined}
          onClose={() => router.replace("/leases", { scroll: false })}
          onCreated={(lease) => router.push(`/leases/${lease.id}`)}
        />
      )}
    </>
  );
}

/** The `?new=1` parameter opens the create wizard, so the content sits inside Suspense. */
export function LeasesView() {
  return (
    <Suspense fallback={null}>
      <LeasesContent />
    </Suspense>
  );
}
