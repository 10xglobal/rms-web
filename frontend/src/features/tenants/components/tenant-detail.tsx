"use client";

import { Suspense } from "react";
import Link from "next/link";
import { FilePlus2, HandCoins, Pencil, UserX } from "lucide-react";
import { BackLink } from "@/components/common/back-link";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ALL_ROWS, type Id, type Tenant } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTabParam } from "@/hooks/use-tab-param";
import { recordPaymentHref } from "@/features/billing/lib/links";
import { useLeases } from "@/features/leases/hooks/use-leases";
import { useTenant } from "../hooks/use-tenants";
import {
  DocumentsTab,
  InvoicesTab,
  LeasesTab,
  NotificationsTab,
  PaymentsTab,
  ProfileTab,
  StatementsTab,
} from "./tenant-tabs";

const TABS = [
  ["profile", "Profile"],
  ["leases", "Leases"],
  ["invoices", "Invoices"],
  ["payments", "Payments"],
  ["statements", "Statements"],
  ["documents", "Documents"],
  ["notifications", "Notifications log"],
] as const;

function TenantTabs({ tenant, canWrite }: { tenant: Tenant; canWrite: boolean }) {
  const [tab, setTab] = useTabParam(TABS.map(([value]) => value));
  const leases = useLeases({ ...ALL_ROWS, tenantId: tenant.id });
  const leaseItems = leases.data?.items ?? [];

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList>
        {TABS.map(([value, label]) => (
          <TabsTrigger key={value} value={value}>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="profile">
        <ProfileTab tenant={tenant} />
      </TabsContent>
      <TabsContent value="leases">
        <LeasesTab tenant={tenant} canWrite={canWrite} />
      </TabsContent>
      <TabsContent value="invoices">
        <InvoicesTab tenantId={tenant.id} />
      </TabsContent>
      <TabsContent value="payments">
        <PaymentsTab tenantId={tenant.id} />
      </TabsContent>
      <TabsContent value="statements">
        {leases.isLoading ? (
          <Skeleton className="h-40 w-full rounded-2xl" />
        ) : (
          // Re-key on the first lease so the selector starts on a lease that exists.
          <StatementsTab key={leaseItems[0]?.id ?? "none"} leases={leaseItems} />
        )}
      </TabsContent>
      <TabsContent value="documents">
        {leases.isLoading ? (
          <Skeleton className="h-40 w-full rounded-2xl" />
        ) : (
          <DocumentsTab leases={leaseItems} canWrite={canWrite} />
        )}
      </TabsContent>
      <TabsContent value="notifications">
        <NotificationsTab tenantId={tenant.id} />
      </TabsContent>
    </Tabs>
  );
}

export function TenantDetail({ id }: { id: Id }) {
  const { user } = useAuth();
  const { data: tenant, isLoading, isError } = useTenant(id);
  const canWrite = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";
  const canRecord = user?.role === "SUPER_ADMIN" || user?.role === "ACCOUNTANT";

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (isError || !tenant) {
    return (
      <>
        <BackLink href="/tenants" label="Tenants" />
        <SectionCard>
          <EmptyState
            icon={UserX}
            title="Tenant not found"
            description="It may have been removed, or you may not have access to it."
          />
        </SectionCard>
      </>
    );
  }

  return (
    <>
      <BackLink href="/tenants" label="Tenants" />
      <PageHeader
        title={tenant.fullName}
        badge={<StatusBadge status={tenant.status} />}
        description={
          tenant.currentUnitNo ? `Unit ${tenant.currentUnitNo}` : "No unit at the moment"
        }
        actions={
          (canWrite || canRecord) && (
            <>
              {canRecord && (
                <Button asChild>
                  <Link href={recordPaymentHref({ tenantId: tenant.id })}>
                    <HandCoins /> Record payment
                  </Link>
                </Button>
              )}
              {canWrite && (
                <>
                  <Button asChild variant="accent">
                    <Link href={`/leases?new=1&tenantId=${tenant.id}`}>
                      <FilePlus2 /> New lease
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href={`/tenants/${tenant.id}/edit`}>
                      <Pencil /> Edit
                    </Link>
                  </Button>
                </>
              )}
            </>
          )
        }
      />
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
        <TenantTabs tenant={tenant} canWrite={canWrite} />
      </Suspense>
    </>
  );
}
