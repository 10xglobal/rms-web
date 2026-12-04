"use client";

import { FileSignature } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status-badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useLeases } from "@/features/leases/hooks/use-leases";
import { formatDate } from "@/lib/utils";
import { PortalRow } from "./portal-parts";

/** The tenant leases as cards. Most tenants have one. */
export function TenantLeases() {
  const { data, isLoading } = useLeases();
  const items = data?.items ?? [];
  return (
    <>
      <PageHeader title="My lease" description="Your rental agreement." />
      <div className="space-y-2 md:grid md:grid-cols-2 md:gap-3 md:space-y-0 lg:grid-cols-3">
        {isLoading ? (
          <Skeleton className="h-16 rounded-2xl" />
        ) : items.length === 0 ? (
          <Card className="md:col-span-full">
            <EmptyState
              icon={FileSignature}
              tone="navy"
              title="No lease yet"
              description="Your lease appears here once the office sets it up."
            />
          </Card>
        ) : (
          items.map((l) => (
            <PortalRow
              key={l.id}
              icon={FileSignature}
              tone="navy"
              title={`Unit ${l.unitNo}`}
              subtitle={
                <>
                  {formatDate(l.startDate)} to {formatDate(l.endDate)} ·{" "}
                  <MoneyText cents={l.monthlyRentCents} /> a month
                </>
              }
              trailing={<StatusBadge status={l.status} />}
              href={`/leases/${l.id}`}
            />
          ))
        )}
      </div>
    </>
  );
}
