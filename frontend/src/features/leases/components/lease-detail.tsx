"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CalendarSync,
  FileSignature,
  FileWarning,
  Handshake,
  HandCoins,
  Upload,
  Wallet,
  XCircle,
} from "lucide-react";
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
import { canAccessPath, useAuth } from "@/lib/auth";
import { recordPaymentHref } from "@/features/billing/lib/links";
import { useLease, useLeaseBalance } from "../hooks/use-leases";
import { canUploadAgreement, isMissingAgreement } from "../lib/agreement";
import { leaseDisplayStatus } from "../lib/expiry";
import { AgreementsPanel } from "./agreements-panel";
import { ExpiryCountdown } from "./expiry-countdown";
import { RenewLeaseDialog, TerminateLeaseDialog } from "./lease-actions";
import { LeaseTerms } from "./lease-terms";
import { MissingAgreementBadge } from "./missing-agreement-flag";
import { RentRevisionsPanel } from "./rent-revisions-panel";

export function LeaseDetail({ id }: { id: Id }) {
  const { user } = useAuth();
  const { data: lease, isLoading, isError } = useLease(id);
  const balance = useLeaseBalance(id);
  const [renewing, setRenewing] = useState(false);
  const [terminating, setTerminating] = useState(false);
  const [uploading, setUploading] = useState(false);

  const canWrite = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";
  const canUploadDoc = canUploadAgreement(user?.role);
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
        badge={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusBadge status={leaseDisplayStatus(lease)} />
            <MissingAgreementBadge lease={lease} />
          </span>
        }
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
          {isMissingAgreement(lease) && (
            <div
              role="status"
              className="flex flex-col gap-3 rounded-2xl border border-amber-500/40 bg-amber-50 p-4 sm:flex-row sm:items-center"
            >
              <FileWarning className="size-6 shrink-0 text-amber-700" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-navy-900">Missing agreement</p>
                <p className="text-sm text-muted-foreground">
                  No signed agreement is on file for this lease.
                  {canUploadDoc ? "" : " Ask a manager to upload it."}
                </p>
              </div>
              {canUploadDoc && (
                <Button className="min-h-11" onClick={() => setUploading(true)}>
                  <Upload /> Upload agreement
                </Button>
              )}
            </div>
          )}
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
            <LeaseTerms
              lease={lease}
              showTenantLink={!!user && canAccessPath(user.role, "/tenants")}
              showUnitLink={!!user && canAccessPath(user.role, "/units")}
            />
          </SectionCard>
          <AgreementsPanel
            leaseId={lease.id}
            canUpload={canUploadDoc}
            uploadOpen={uploading}
            onUploadOpenChange={setUploading}
          />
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
