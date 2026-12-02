"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Building2,
  DoorOpen,
  FileWarning,
  Gavel,
  Home,
  Percent,
  Scale,
  Wallet,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { CardSkeleton, KpiCardSkeleton } from "@/components/common/skeletons";
import type { DashboardSummary, Role } from "@/lib/api/types";
import { cn, formatMoney } from "@/lib/utils";
import { useDashboardSummary } from "../hooks/use-dashboard-summary";
import { DEFAULT_RANGE, rangeFor, rangeLabel, type RangeId } from "../lib/range";
import {
  ExpiringLeasesCard,
  OpenMaintenanceCard,
  RecentPaymentsCard,
  TopOverdueCard,
} from "./alert-lists";
import { CollectionsChart, IncomeExpenseChart, OccupancyDonut } from "./charts";
import { DateRangeFilter } from "./date-range-filter";
import { QuickActions } from "./quick-actions";

interface DashboardOverviewProps {
  firstName: string;
  role: Role;
}

export function DashboardOverview({ firstName, role }: DashboardOverviewProps) {
  const [rangeId, setRangeId] = useState<RangeId>(DEFAULT_RANGE);
  const range = useMemo(() => rangeFor(rangeId), [rangeId]);
  const { data, isLoading, isError, isFetching, refetch } = useDashboardSummary(range);

  return (
    <>
      <PageHeader
        title={`Good day, ${firstName}`}
        description="Here is how the complex is doing today."
        actions={<DateRangeFilter value={rangeId} onChange={setRangeId} />}
      />
      <div className="space-y-6">
        <QuickActions role={role} />
        {isLoading ? (
          <DashboardSkeleton />
        ) : isError || !data ? (
          <Card>
            <EmptyState
              icon={AlertCircle}
              tone="red"
              title="Could not load the dashboard"
              description="Check your connection and try again."
              action={<Button onClick={() => refetch()}>Retry</Button>}
            />
          </Card>
        ) : (
          <div
            className={cn("space-y-6 transition-opacity", isFetching && "opacity-60")}
            aria-busy={isFetching}
          >
            <DashboardContent data={data} rangeText={rangeLabel(rangeId)} />
          </div>
        )}
      </div>
    </>
  );
}

function DashboardContent({ data, rangeText }: { data: DashboardSummary; rangeText: string }) {
  const { units, collections, outstanding } = data;
  const hasCollections = data.monthlyCollections.some(
    (m) => m.billedCents > 0 || m.collectedCents > 0,
  );
  const hasIncomeExpense = data.monthlyIncomeExpense.some(
    (m) => m.incomeCents > 0 || m.expensesCents > 0,
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiCard label="Total units" value={units.total} icon={Building2} tone="navy" />
        <KpiCard label="Occupied" value={units.occupied} icon={Home} tone="green" />
        <KpiCard
          label="Vacant"
          value={units.vacant}
          icon={DoorOpen}
          tone="blue"
          hint={units.maintenance > 0 ? `${units.maintenance} under maintenance` : undefined}
        />
        <KpiCard label="Occupancy" value={`${units.occupancyPct}%`} icon={Percent} tone="amber" />
        <KpiCard
          label="Collected this month"
          value={<MoneyText cents={collections.collectedCents} />}
          icon={Wallet}
          tone="green"
          hint={`${collections.collectionRatePct}% of ${formatMoney(collections.billedCents)} billed`}
        />
        <KpiCard
          label="Outstanding balance"
          value={<MoneyText cents={outstanding.totalCents} />}
          icon={Scale}
          tone="orange"
        />
        <KpiCard
          label="Overdue invoices"
          value={outstanding.overdueInvoiceCount}
          icon={FileWarning}
          tone="red"
          hint={formatMoney(outstanding.overdueCents)}
        />
        <KpiCard
          label="Penalties this month"
          value={<MoneyText cents={outstanding.penaltiesThisMonthCents} />}
          icon={Gavel}
          tone="purple"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Rent collections</CardTitle>
              <CardDescription>Billed versus collected, {rangeText}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {hasCollections ? (
              <CollectionsChart data={data.monthlyCollections} />
            ) : (
              <EmptyState
                icon={BarChart3}
                tone="blue"
                title="No collections in this range"
                description="Billed and collected rent will chart here."
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Occupancy</CardTitle>
              <CardDescription>Units by current state</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {units.total > 0 ? (
              <OccupancyDonut
                pct={units.occupancyPct}
                slices={[
                  { name: "Occupied", value: units.occupied, color: "var(--success)" },
                  { name: "Vacant", value: units.vacant, color: "var(--info)" },
                  { name: "Repairs", value: units.maintenance, color: "var(--warning)" },
                ]}
              />
            ) : (
              <EmptyState
                icon={Building2}
                tone="teal"
                title="No units yet"
                description="Add units to see occupancy."
              />
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Income versus expenses</CardTitle>
              <CardDescription>Cash received and money spent, {rangeText}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {hasIncomeExpense ? (
              <IncomeExpenseChart data={data.monthlyIncomeExpense} />
            ) : (
              <EmptyState
                icon={BarChart3}
                tone="amber"
                title="No income or expenses in this range"
                description="Payments and expenses will chart here."
              />
            )}
          </CardContent>
        </Card>
        <ExpiringLeasesCard data={data.expiringLeases} />
      </div>

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
        <TopOverdueCard tenants={data.topOverdueTenants} />
        <RecentPaymentsCard payments={data.recentPayments} />
        <OpenMaintenanceCard jobs={data.openMaintenance} totalOpen={data.openMaintenanceJobs} />
      </div>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <KpiCardSkeleton key={i} />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <div className="lg:col-span-2">
          <CardSkeleton height="h-64" />
        </div>
        <CardSkeleton height="h-64" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <div className="lg:col-span-2">
          <CardSkeleton height="h-64" />
        </div>
        <CardSkeleton height="h-64" />
      </div>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
        <CardSkeleton height="h-56" />
        <CardSkeleton height="h-56" />
        <CardSkeleton height="h-56" />
      </div>
    </div>
  );
}
