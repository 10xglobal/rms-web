"use client";

import { useState } from "react";
import { ArrowRight, Download, Loader2, TrendingUp } from "lucide-react";
import { toast } from "@/lib/toast";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { MoneyText } from "@/components/common/money-text";
import { SectionCard } from "@/components/common/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/utils";
import { errorMessage, rentRevisionsApi, saveFile, type Lease, type RentRevision } from "@/lib/api";
import { useLeaseRentRevisions } from "../hooks/use-leases";

/** Rent history of a lease: the starting rent and every annual revision, newest first. */
export function RentRevisionsPanel({ lease }: { lease: Lease }) {
  const { data, isLoading } = useLeaseRentRevisions(lease.id);
  const [busyId, setBusyId] = useState<string | null>(null);
  const revisions = data ?? [];

  async function downloadNotice(revision: RentRevision) {
    setBusyId(revision.id);
    try {
      saveFile(await rentRevisionsApi.noticePdf(revision.id));
    } catch (error) {
      toast.error("Revision not applied", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <SectionCard title="Rent revision history">
      {isLoading ? (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : revisions.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          tone="amber"
          title="No revisions yet"
          description={`The first annual increase applies on the next revision date (${formatDate(lease.nextRevisionDate)}).`}
          className="py-6"
        />
      ) : null}
      {revisions.length > 0 && (
        <ol className="space-y-3">
          {revisions.map((revision) => (
            <li key={revision.id} className="rounded-xl border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">
                  <DateText value={revision.effectiveDate} />
                </p>
                <Badge tone="amber">+{(revision.rateBps / 100).toFixed(2)}%</Badge>
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm">
                <MoneyText cents={revision.oldRentCents} className="text-muted-foreground" />
                <ArrowRight className="size-3.5 text-muted-foreground" aria-label="to" />
                <MoneyText cents={revision.newRentCents} className="font-semibold" />
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  {revision.noticeSentAt ? (
                    <>
                      Notice sent <DateText value={revision.noticeSentAt} />
                    </>
                  ) : (
                    "Notice not sent yet"
                  )}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void downloadNotice(revision)}
                  disabled={busyId === revision.id}
                >
                  {busyId === revision.id ? <Loader2 className="animate-spin" /> : <Download />}
                  Notice PDF
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">
        Started at <MoneyText cents={lease.initialRentCents} /> on{" "}
        <DateText value={lease.startDate} />. Next revision on{" "}
        <DateText value={lease.nextRevisionDate} />.
      </p>
    </SectionCard>
  );
}
