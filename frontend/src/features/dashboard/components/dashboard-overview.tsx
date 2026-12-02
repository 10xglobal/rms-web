"use client";

import Link from "next/link";
import { AlertCircle, Building2, CalendarClock, DoorOpen, Wallet } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/common/empty-state";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { CardSkeleton, KpiCardSkeleton } from "@/components/common/skeletons";
import { Timeline, type TimelineItem } from "@/components/common/timeline";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/utils";
import { useDashboardSummary } from "../hooks/use-dashboard-summary";
import { CollectionRateDonut } from "./collection-rate-donut";
import { CollectionsChart } from "./collections-chart";

export function DashboardOverview() {
  const { data, isLoading, isError, refetch } = useDashboardSummary();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <KpiCardSkeleton key={i} />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <CardSkeleton height="h-72" />
          </div>
          <CardSkeleton height="h-72" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <EmptyState
          icon={AlertCircle}
          tone="red"
          title="Could not load the dashboard"
          description="Check your connection and try again."
          action={<Button onClick={() => refetch()}>Retry</Button>}
        />
      </Card>
    );
  }

    const activity: TimelineItem[] = data.recentActivity.map((a) => ({
    id: a.id,
    title: a.title,
    description: a.description,
    at: a.at,
    tone: a.tone,
  }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard
          label="Occupied units"
          value={`${data.units.occupied} / ${data.units.total}`}
          icon={Building2}
          tone="green"
          hint={`${Math.round(data.units.occupancyPct)}% occupancy`}
        />
        <KpiCard label="Vacant units" value={data.units.vacant} icon={DoorOpen} tone="blue" />
        <KpiCard
          label="Collected this month"
          value={<MoneyText cents={data.collections.collectedCents} />}
          icon={Wallet}
          tone="amber"
          hint={`of ${formatMoney(data.collections.billedCents)} billed`}
        />
        <KpiCard
          label="Outstanding balance"
          value={<MoneyText cents={data.outstanding.totalCents} />}
          icon={AlertCircle}
          tone="red"
          hint={`${data.outstanding.overdueInvoiceCount} overdue invoices`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Rent collections</CardTitle>
              <CardDescription>Billed versus collected, last 12 months</CardDescription>
            </div>
            <Link href="/reports" className="text-sm font-semibold text-info hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent>
            <CollectionsChart data={data.monthlyCollections} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Collection rate</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <CollectionRateDonut pct={data.collections.collectionRatePct} />
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <CalendarClock className="size-4" /> Expiring leases (30 days)
                </span>
                <span className="font-semibold">{data.expiringLeases.within30}</span>
              </div>
              <Progress value={(data.expiringLeases.within30 / Math.max(1, data.units.total)) * 100} tone="warning" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent activity</CardTitle>
          <Link href="/notifications" className="text-sm font-semibold text-info hover:underline">
            View all
          </Link>
        </CardHeader>
        <CardContent>
          <Timeline items={activity} />
        </CardContent>
      </Card>
    </div>
  );
}
