"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarSync, FileSignature, Handshake, HandCoins, Wallet, XCircle } from "lucide-react";
import { BackLink } from "@/components/common/back-link";
import { EmptyState } from "@/components/common/empty-state";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Id } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { recordPaymentHref } from "@/features/billing/lib/links";
import { useLease, useLeaseBalance } from "../hooks/use-leases";
import { leaseDisplayStatus } from "../lib/expiry";
import { AgreementsPanel } from "./agreements-panel";
import { ExpiryCountdown } from "./expiry-countdown";
import { RenewLeaseDialog, TerminateLeaseDialog } from "./lease-actions";
import { LeaseTerms } from "./lease-terms";
import { RentRevisionsPanel } from "./rent-revisions-panel";

export function LeaseDetail({ id }: { id: Id }) {
  const { user } = useAuth();
  const { data: lease, isLoading, isError } = useLease(id);
  const balance = useLeaseBalance(id);
  const [renewing, setRenewing] = useState(false);
  const [terminating, setTerminating] = useState(false);

  const canWrite = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";
  const canRecord = user?.role === "SUPER_ADMIN" || user?.role === "ACCOUNTANT";
  const isTenant = user?.role === "TENANT";

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (isError || !lease) {
    return (
      <>
        <BackLink href="/leases" label="Leases" />
        <SectionCard>
          <EmptyState
            icon={FileSignature}
            title="Lease not found"
            description="It may have been removed, or you may not have access to it."
          />
        </SectionCard>
      </>
    );
  }

  const runnable = lease.status === "ACTIVE" || lease.status === "EXPIRED";

  return (
    <>
      <BackLink href="/leases" label={isTenant ? "My lease" : "Leases"} />
      <PageHeader
        title={`Lease for unit ${lease.unitNo}`}
        badge={<StatusBadge status={leaseDisplayStatus(lease)} />}
        description={lease.tenantName}
        actions={
          <>
            {(lease.status === "MOVE_OUT" || lease.status === "CLOSED") && (
              <Button asChild variant={lease.status === "MOVE_OUT" ? "accent" : "outline"}>
                <Link href={`/settlements/${lease.id}`}>
                  <Handshake /> Move-out and settlement
                </Link>
              </Button>
            )}
            {canRecord && runnable && (
              <Button asChild>
                <Link href={recordPaymentHref({ leaseId: lease.id })}>
                  <HandCoins /> Record payment
                </Link>
              </Button>
            )}
            {canWrite && runnable && (
              <>
                <Button variant="accent" onClick={() => setRenewing(true)}>
                  <CalendarSync /> Renew
                </Button>
                <Button
                  variant="outline"
                  className="text-danger-strong"
                  onClick={() => setTerminating(true)}
                >
                  <XCircle /> Terminate
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <ExpiryCountdown lease={lease} />
          <div className="grid grid-cols-2 gap-3 lg:gap-4">
            <KpiCard
              label="Monthly rent"
              value={<MoneyText cents={lease.monthlyRentCents} />}
              icon={Wallet}
              tone="blue"
            />
            <KpiCard
              label="Outstanding"
              value={<MoneyText cents={balance.data?.totalOutstandingCents ?? 0} />}
              icon={Wallet}
              tone={balance.data && balance.data.totalOutstandingCents > 0 ? "red" : "green"}
              hint={
                balance.data && balance.data.overdueInvoiceCount > 0
                  ? `${balance.data.overdueInvoiceCount} overdue`
                  : undefined
              }
            />
          </div>
          <SectionCard title="Lease terms">
            <LeaseTerms lease={lease} showTenantLink={!isTenant} />
          </SectionCard>
          <AgreementsPanel leaseId={lease.id} canUpload={canWrite} />
        </div>
        <div className="space-y-4">
          <RentRevisionsPanel lease={lease} />
        </div>
      </div>

      {canWrite && runnable && (
        <>
          <RenewLeaseDialog lease={lease} open={renewing} onOpenChange={setRenewing} />
          <TerminateLeaseDialog lease={lease} open={terminating} onOpenChange={setTerminating} />
        </>
      )}
    </>
  );
}
