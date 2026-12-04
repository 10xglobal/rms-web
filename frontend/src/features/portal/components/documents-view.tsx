"use client";

import { ClipboardCheck, FileSignature, FolderOpen, Handshake, TrendingUp } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useInspections } from "@/features/inventory/hooks/use-inventory";
import { INSPECTION_TYPE_LABELS } from "@/features/inventory/lib/inspections";
import { useLeaseAgreements, useLeaseRentRevisions } from "@/features/leases/hooks/use-leases";
import { useSettlements } from "@/features/settlements/hooks/use-settlements";
import { inspectionsApi, leasesApi, rentRevisionsApi, settlementsApi } from "@/lib/api";
import { useInvalidate } from "@/lib/query/invalidate";
import { formatDate } from "@/lib/utils";
import { useMyLease } from "../hooks/use-portal";
import { DownloadButton } from "./download-button";
import { PortalRow, PortalSection } from "./portal-parts";

const NONE = "Nothing here yet.";

function Empty({ text = NONE }: { text?: string }) {
  return (
    <p className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">{text}</p>
  );
}

/** Everything the tenant may keep: lease agreement, signed inspections, settlement, notices. */
export function DocumentsView() {
  const invalidate = useInvalidate();
  const { lease, isLoading: leaseLoading } = useMyLease();
  const agreements = useLeaseAgreements(lease?.id);
  const inspections = useInspections();
  const settlements = useSettlements();
  const revisions = useLeaseRentRevisions(lease?.id);

  const signed = (inspections.data?.items ?? []).filter((i) => i.status === "SIGNED");
  const statements = (settlements.data?.items ?? []).filter(
    (s) => s.status === "APPROVED" || s.status === "COMPLETED",
  );
  const notices = (revisions.data ?? []).filter((r) => r.noticeDocument !== null);
  const loading = leaseLoading || agreements.isLoading || inspections.isLoading;

  return (
    <PullToRefresh onRefresh={() => invalidate("leases", "inspections", "settlements")}>
      <PageHeader title="Documents" description="Your lease papers and signed records." />
      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      ) : !lease ? (
        <Card>
          <EmptyState
            icon={FolderOpen}
            title="No documents yet"
            description="Documents appear once you have a lease."
          />
        </Card>
      ) : (
        <div className="space-y-6 md:grid md:grid-cols-2 md:gap-6 md:space-y-0">
          <PortalSection title="Lease agreement">
            {(agreements.data ?? []).length === 0 ? (
              <Empty text="Your signed agreement has not been uploaded yet." />
            ) : (
              (agreements.data ?? []).map((a) => (
                <PortalRow
                  key={a.id}
                  icon={FileSignature}
                  tone="navy"
                  title={a.file.name}
                  subtitle={`Version ${a.version} · ${formatDate(a.uploadedAt)}`}
                  trailing={
                    <DownloadButton
                      label="Download lease agreement"
                      load={() => leasesApi.downloadAgreement(lease.id, a.id)}
                    />
                  }
                />
              ))
            )}
          </PortalSection>

          <PortalSection title="Signed inspections">
            {signed.length === 0 ? (
              <Empty text="Signed move in and move out reports will be kept here." />
            ) : (
              signed.map((i) => (
                <PortalRow
                  key={i.id}
                  icon={ClipboardCheck}
                  tone="purple"
                  title={`${INSPECTION_TYPE_LABELS[i.type]}, unit ${i.unitNo}`}
                  subtitle={formatDate(i.date)}
                  trailing={
                    <DownloadButton
                      label="Download inspection report"
                      load={() => inspectionsApi.pdf(i.id)}
                    />
                  }
                />
              ))
            )}
          </PortalSection>

          <PortalSection title="Settlement statement">
            {statements.length === 0 ? (
              <Empty text="A settlement statement appears after you move out." />
            ) : (
              statements.map((s) => (
                <PortalRow
                  key={s.id}
                  icon={Handshake}
                  tone="green"
                  title={`Deposit settlement, unit ${s.unitNo}`}
                  subtitle={formatDate(s.createdAt)}
                  trailing={
                    <DownloadButton
                      label="Download settlement statement"
                      load={() => settlementsApi.statementPdf(s.id)}
                    />
                  }
                />
              ))
            )}
          </PortalSection>

          <PortalSection title="Rent revision notices">
            {notices.length === 0 ? (
              <Empty text="Rent increase notices will be kept here." />
            ) : (
              notices.map((r) => (
                <PortalRow
                  key={r.id}
                  icon={TrendingUp}
                  tone="amber"
                  title={`Rent notice, from ${formatDate(r.effectiveDate)}`}
                  subtitle={`Unit ${r.unitNo}`}
                  trailing={
                    <DownloadButton
                      label="Download rent revision notice"
                      load={() => rentRevisionsApi.noticePdf(r.id)}
                    />
                  }
                />
              ))
            )}
          </PortalSection>
        </div>
      )}
    </PullToRefresh>
  );
}
