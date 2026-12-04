"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { Building2, FilePlus2, FileSignature, Pencil } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { BackLink } from "@/components/common/back-link";
import { DataTable } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { InfoList } from "@/components/common/info-list";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ALL_ROWS, type Id, type InventoryItem, type MaintenanceJob, type Unit } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTabParam } from "@/hooks/use-tab-param";
import { useInventory } from "@/features/inventory/hooks/use-inventory";
import { ExpiryCountdown } from "@/features/leases/components/expiry-countdown";
import { LeaseTerms } from "@/features/leases/components/lease-terms";
import { LedgerTable } from "@/features/leases/components/ledger-table";
import { useLease, useLeaseBalance } from "@/features/leases/hooks/use-leases";
import { leaseDisplayStatus } from "@/features/leases/lib/expiry";
import { useMaintenanceJobs } from "@/features/maintenance/hooks/use-maintenance";
import { UNIT_TYPE_LABELS } from "../schemas/unit";
import { useProperties, useUnit } from "../hooks/use-units";
import { UnitFormDialog } from "./unit-form-dialog";

const CATEGORY_LABELS: Record<InventoryItem["category"], string> = {
  FURNITURE: "Furniture",
  APPLIANCE: "Appliance",
  FIXTURE: "Fixture",
  KEY: "Key",
  FITTING: "Fitting",
};

const inventoryColumns: ColumnDef<InventoryItem, unknown>[] = [
  {
    accessorKey: "name",
    header: "Item",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.name}</span>,
  },
  {
    accessorKey: "category",
    header: "Category",
    cell: ({ row }) => CATEGORY_LABELS[row.original.category],
    meta: { card: "subtitle" },
  },
  {
    accessorKey: "condition",
    header: "Condition",
    cell: ({ row }) => <StatusBadge status={row.original.condition} />,
    meta: { card: "trailing" },
  },
  { accessorKey: "quantity", header: "Qty" },
  {
    accessorKey: "replacementCostCents",
    header: "Replacement cost",
    cell: ({ row }) => <MoneyText cents={row.original.replacementCostCents} />,
  },
  {
    accessorKey: "remarks",
    header: "Remarks",
    cell: ({ row }) => row.original.remarks ?? "-",
  },
];

const maintenanceColumns: ColumnDef<MaintenanceJob, unknown>[] = [
  {
    accessorKey: "title",
    header: "Job",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.title}</span>,
  },
  {
    accessorKey: "number",
    header: "Number",
    meta: { card: "subtitle" },
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "priority",
    header: "Priority",
    cell: ({ row }) => <StatusBadge status={row.original.priority} />,
  },
  {
    accessorKey: "reportedAt",
    header: "Reported",
    cell: ({ row }) => <DateText value={row.original.reportedAt} />,
  },
  {
    accessorKey: "totalCostCents",
    header: "Cost",
    cell: ({ row }) => <MoneyText cents={row.original.totalCostCents} />,
  },
];

function OverviewTab({ unit }: { unit: Unit }) {
  const properties = useProperties();
  const property = properties.data?.items.find((p) => p.id === unit.propertyId);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <SectionCard title="Unit details" className="lg:col-span-2">
        <InfoList
          items={[
            { label: "Property", value: property?.name },
            { label: "Unit number", value: unit.unitNo },
            { label: "Type", value: UNIT_TYPE_LABELS[unit.type] },
            { label: "Floor", value: unit.floor },
            { label: "Bedrooms", value: unit.bedrooms },
            { label: "Size", value: `${unit.sizeSqft} sq ft` },
            { label: "Advertised rent", value: <MoneyText cents={unit.baseRentCents} /> },
            { label: "Status", value: <StatusBadge status={unit.status} /> },
          ]}
        />
      </SectionCard>
      <SectionCard title="Occupancy">
        {unit.currentLeaseId ? (
          <div className="space-y-3">
            <div>
              <p className="text-xs text-muted-foreground">Current tenant</p>
              <p className="font-semibold">{unit.currentTenantName}</p>
            </div>
            <Button asChild variant="outline" className="w-full">
              <Link href={`/leases/${unit.currentLeaseId}`}>
                <FileSignature /> Open lease
              </Link>
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {unit.status === "MAINTENANCE"
              ? "This unit is under maintenance and cannot be let."
              : "This unit is vacant."}
          </p>
        )}
      </SectionCard>
    </div>
  );
}

function CurrentLeaseTab({ unit, canWrite }: { unit: Unit; canWrite: boolean }) {
  const lease = useLease(unit.currentLeaseId ?? undefined);
  const balance = useLeaseBalance(unit.currentLeaseId ?? undefined);

  if (!unit.currentLeaseId) {
    return (
      <SectionCard>
        <EmptyState
          icon={FileSignature}
          tone="teal"
          title="No live lease"
          description="This unit has no active lease right now."
          action={
            canWrite && unit.status === "VACANT" ? (
              <Button asChild>
                <Link href={`/leases?new=1&unitId=${unit.id}`}>
                  <FilePlus2 /> Create lease
                </Link>
              </Button>
            ) : undefined
          }
        />
      </SectionCard>
    );
  }
  if (lease.isLoading || !lease.data) {
    return <Skeleton className="h-64 w-full rounded-2xl" />;
  }
  const data = lease.data;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <KpiCard
          label="Outstanding"
          value={<MoneyText cents={balance.data?.totalOutstandingCents ?? 0} />}
          tone="red"
          icon={FileSignature}
        />
        <KpiCard
          label="Monthly rent"
          value={<MoneyText cents={data.monthlyRentCents} />}
          tone="blue"
          icon={FileSignature}
        />
      </div>
      <ExpiryCountdown lease={data} />
      <SectionCard
        title="Lease terms"
        action={
          <div className="flex items-center gap-2">
            <StatusBadge status={leaseDisplayStatus(data)} />
            <Link href={`/leases/${data.id}`} className="text-sm font-medium text-info">
              View all
            </Link>
          </div>
        }
      >
        <LeaseTerms lease={data} />
      </SectionCard>
    </div>
  );
}

function InventoryTab({ unitId }: { unitId: Id }) {
  const { data, isLoading, isError, refetch } = useInventory({ ...ALL_ROWS, unitId });
  return (
    <DataTable
      columns={inventoryColumns}
      data={data?.items ?? []}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      searchPlaceholder="Search inventory"
      emptyTitle="No inventory recorded"
      emptyDescription="Furniture, appliances and keys for this unit appear here."
      filters={[
        {
          columnId: "condition",
          label: "Condition",
          options: ["NEW", "GOOD", "FAIR", "POOR", "DAMAGED", "MISSING"].map((value) => ({
            value,
            label: value.charAt(0) + value.slice(1).toLowerCase(),
          })),
        },
      ]}
    />
  );
}

function MaintenanceTab({ unitId }: { unitId: Id }) {
  const { data, isLoading, isError, refetch } = useMaintenanceJobs({
    ...ALL_ROWS,
    unitId,
    sort: "-reportedAt",
  });
  return (
    <DataTable
      columns={maintenanceColumns}
      data={data?.items ?? []}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      searchPlaceholder="Search jobs"
      emptyTitle="No maintenance history"
      emptyDescription="Repairs and service jobs for this unit appear here."
      filters={[
        {
          columnId: "status",
          label: "Status",
          options: [
            { label: "Requested", value: "REQUESTED" },
            { label: "Approved", value: "APPROVED" },
            { label: "In progress", value: "IN_PROGRESS" },
            { label: "Completed", value: "COMPLETED" },
            { label: "Cancelled", value: "CANCELLED" },
          ],
        },
      ]}
    />
  );
}

function UnitTabs({
  unit,
  canWrite,
  canSeeLease,
}: {
  unit: Unit;
  canWrite: boolean;
  canSeeLease: boolean;
}) {
  const tabs = canSeeLease
    ? ["overview", "lease", "inventory", "maintenance", "ledger"]
    : ["overview", "inventory", "maintenance"];
  const [tab, setTab] = useTabParam(tabs);
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="overview">Overview</TabsTrigger>
        {canSeeLease && <TabsTrigger value="lease">Current lease</TabsTrigger>}
        <TabsTrigger value="inventory">Inventory</TabsTrigger>
        <TabsTrigger value="maintenance">Maintenance history</TabsTrigger>
        {canSeeLease && <TabsTrigger value="ledger">Ledger</TabsTrigger>}
      </TabsList>
      <TabsContent value="overview">
        <OverviewTab unit={unit} />
      </TabsContent>
      {canSeeLease && (
        <TabsContent value="lease">
          <CurrentLeaseTab unit={unit} canWrite={canWrite} />
        </TabsContent>
      )}
      <TabsContent value="inventory">
        <InventoryTab unitId={unit.id} />
      </TabsContent>
      <TabsContent value="maintenance">
        <MaintenanceTab unitId={unit.id} />
      </TabsContent>
      {canSeeLease && (
        <TabsContent value="ledger">
          {unit.currentLeaseId ? (
            <LedgerTable leaseId={unit.currentLeaseId} />
          ) : (
            <SectionCard>
              <EmptyState
                title="No ledger"
                description="The ledger follows the live lease. This unit has none."
              />
            </SectionCard>
          )}
        </TabsContent>
      )}
    </Tabs>
  );
}

export function UnitDetail({ id }: { id: Id }) {
  const { user } = useAuth();
  const { data: unit, isLoading, isError } = useUnit(id);
  const [editing, setEditing] = useState(false);
  const canWrite = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";
  // Maintenance staff cannot read leases or ledgers, so those tabs are hidden for them.
  const canSeeLease = !!user && user.role !== "MAINTENANCE" && user.role !== "TENANT";

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (isError || !unit) {
    return (
      <>
        <BackLink href="/units" label="Units" />
        <SectionCard>
          <EmptyState
            icon={Building2}
            title="Unit not found"
            description="It may have been removed, or you may not have access to it."
          />
        </SectionCard>
      </>
    );
  }

  return (
    <>
      <BackLink href="/units" label="Units" />
      <PageHeader
        title={`Unit ${unit.unitNo}`}
        badge={<StatusBadge status={unit.status} />}
        description={`${UNIT_TYPE_LABELS[unit.type]}, floor ${unit.floor}`}
        actions={
          canWrite && (
            <>
              {unit.status === "VACANT" && (
                <Button asChild variant="accent">
                  <Link href={`/leases?new=1&unitId=${unit.id}`}>
                    <FilePlus2 /> New lease
                  </Link>
                </Button>
              )}
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil /> Edit
              </Button>
            </>
          )
        }
      />
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
        <UnitTabs unit={unit} canWrite={canWrite} canSeeLease={canSeeLease} />
      </Suspense>
      {canWrite && <UnitFormDialog open={editing} onOpenChange={setEditing} unit={unit} />}
    </>
  );
}
