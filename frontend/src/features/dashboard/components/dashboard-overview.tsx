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
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/common/empty-state";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { CardSkeleton, KpiCardSkeleton } from "@/components/common/skeletons";
import type { DashboardSummary, Role } from "@/lib/api/types";
import { cn, formatDate, formatMoney, nowInColombo } from "@/lib/utils";
import { useDashboardSummary } from "../hooks/use-dashboard-summary";
import { DEFAULT_RANGE, rangeFor, rangeLabel, type RangeId } from "../lib/range";
import {
  ExpiringLeasesCard,
  OpenMaintenanceCard,
  RecentPaymentsCard,
  TopOverdueCard,
} from "./alert-lists";
import { CollectionsChart, IncomeExpenseChart, OccupancyDonut } from "./lazy-charts";
import { DateRangeFilter } from "./date-range-filter";
import { QuickActions } from "./quick-actions";

interface DashboardOverviewProps {
  firstName: string;
  role: Role;
}

function greeting(): string {
  const hour = nowInColombo().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** Phone only header: greeting, the featured collections figure and the period selector. */
function MobileHero({
  firstName,
  data,
  rangeId,
  onRangeChange,
}: {
  firstName: string;
  data?: DashboardSummary;
  rangeId: RangeId;
  onRangeChange: (id: RangeId) => void;
}) {
  const collections = data?.collections;
  return (
    <section className="relative overflow-hidden rounded-3xl bg-navy-800 p-5 text-white shadow-soft md:hidden">
      <div className="pointer-events-none absolute -top-16 -right-12 size-44 rounded-full bg-amber-500/15" />
      <div className="relative">
        <p className="text-sm text-white/70">{formatDate(new Date())}</p>
        <h1 className="mt-0.5 text-xl font-bold text-white!">
          {greeting()}
          {firstName ? `, ${firstName}` : ""}
        </h1>

        <p className="mt-5 text-xs font-medium text-white/70">Collected this month</p>
        {collections ? (
          <>
            <p className="tabular mt-1 text-3xl font-bold text-amber-500">
              <MoneyText cents={collections.collectedCents} />
            </p>
            <Progress
              value={collections.collectionRatePct}
              tone="amber"
              className="mt-3 h-2 bg-white/15"
              aria-label="Collection rate"
            />
            <p className="mt-2 text-xs text-white/70">
              {collections.collectionRatePct}% of {formatMoney(collections.billedCents)} billed
            </p>
          </>
        ) : (
          <div className="mt-2 space-y-3">
            <Skeleton className="h-9 w-48 bg-white/15" />
            <Skeleton className="h-2 w-full bg-white/15" />
          </div>
        )}

        <div className="mt-4">
          <DateRangeFilter value={rangeId} onChange={onRangeChange} />
        </div>
      </div>
    </section>
  );
}

export function DashboardOverview({ firstName, role }: DashboardOverviewProps) {
  const [rangeId, setRangeId] = useState<RangeId>(DEFAULT_RANGE);
  const range = useMemo(() => rangeFor(rangeId), [rangeId]);
  const { data, isLoading, isError, isFetching, refetch } = useDashboardSummary(range);

  return (
    <>
      <MobileHero firstName={firstName} data={data} rangeId={rangeId} onRangeChange={setRangeId} />
      <PageHeader
        className="hidden md:flex"
        title={`${greeting()}, ${firstName}`}
        description="Here is how the complex is doing today."
        actions={<DateRangeFilter value={rangeId} onChange={setRangeId} />}
      />
      <div className="mt-4 space-y-4 md:mt-0 md:space-y-6">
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
            className={cn("space-y-4 transition-opacity md:space-y-6", isFetching && "opacity-60")}
            aria-busy={isFetching}
          >
            <DashboardContent data={data} rangeText={rangeLabel(rangeId)} />
          </div>
        )}
      </div>
    </>
  );
}

/** Phones scroll the KPI cards sideways, tablets and desktops show a grid. */
const KPI_ROW =
  "no-scrollbar -mx-4 flex scroll-px-4 snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-2 md:gap-4 xl:grid-cols-4 md:overflow-visible md:px-0 md:pb-0";
const KPI_CARD = "w-44 shrink-0 snap-start md:w-auto";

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
      <div className={KPI_ROW} tabIndex={0} role="region" aria-label="Key figures">
        <KpiCard
          label="Total units"
          value={units.total}
          icon={Building2}
          tone="navy"
          className={KPI_CARD}
        />
        <KpiCard
          label="Occupied"
          value={units.occupied}
          icon={Home}
          tone="green"
          className={KPI_CARD}
        />
        <KpiCard
          label="Vacant"
          value={units.vacant}
          icon={DoorOpen}
          tone="blue"
          hint={units.maintenance > 0 ? `${units.maintenance} under maintenance` : undefined}
          className={KPI_CARD}
        />
        <KpiCard
          label="Occupancy"
          value={`${units.occupancyPct}%`}
          icon={Percent}
          tone="amber"
          className={KPI_CARD}
        />
        {/* On phones this figure is the featured number in the hero above. */}
        <KpiCard
          label="Collected this month"
          value={<MoneyText cents={collections.collectedCents} />}
          icon={Wallet}
          tone="green"
          hint={`${collections.collectionRatePct}% of ${formatMoney(collections.billedCents)} billed`}
          className="hidden md:flex"
        />
        <KpiCard
          label="Outstanding balance"
          value={<MoneyText cents={outstanding.totalCents} />}
          icon={Scale}
          tone="orange"
          className={KPI_CARD}
        />
        <KpiCard
          label="Overdue invoices"
          value={outstanding.overdueInvoiceCount}
          icon={FileWarning}
          tone="red"
          hint={formatMoney(outstanding.overdueCents)}
          className={KPI_CARD}
        />
        <KpiCard
          label="Penalties this month"
          value={<MoneyText cents={outstanding.penaltiesThisMonthCents} />}
          icon={Gavel}
          tone="purple"
          className={KPI_CARD}
        />
      </div>

      <div className="grid gap-4 md:gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Rent collections</CardTitle>
              <CardDescription>Billed versus collected, {rangeText}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="px-2 sm:px-5">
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

      <div className="grid gap-4 md:gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Income versus expenses</CardTitle>
              <CardDescription>Cash received and money spent, {rangeText}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="px-2 sm:px-5">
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

      <div className="grid gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <TopOverdueCard tenants={data.topOverdueTenants} />
        <RecentPaymentsCard payments={data.recentPayments} />
        <OpenMaintenanceCard jobs={data.openMaintenance} totalOpen={data.openMaintenanceJobs} />
      </div>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4 md:space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className={KPI_ROW} tabIndex={0} role="region" aria-label="Key figures">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className={KPI_CARD}>
            <KpiCardSkeleton />
          </div>
        ))}
      </div>
      <div className="grid gap-4 md:gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <div className="lg:col-span-2">
          <CardSkeleton height="h-44 md:h-64" />
        </div>
        <CardSkeleton height="h-44 md:h-64" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <CardSkeleton height="h-40 md:h-56" />
        <CardSkeleton height="h-40 md:h-56" />
        <CardSkeleton height="h-40 md:h-56" />
      </div>
    </div>
  );
}
