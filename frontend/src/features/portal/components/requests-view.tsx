"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Wrench } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { Fab } from "@/components/common/fab";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { JobStatusBadge } from "@/features/maintenance/components/job-card";
import { useMaintenanceJobs } from "@/features/maintenance/hooks/use-maintenance";
import { useInvalidate } from "@/lib/query/invalidate";
import { formatDate } from "@/lib/utils";
import { useMyLease } from "../hooks/use-portal";
import { PortalRow } from "./portal-parts";
import { RequestForm } from "./request-form";

type Tab = "open" | "closed";

function RequestsContent() {
  const router = useRouter();
  const params = useSearchParams();
  const invalidate = useInvalidate();
  const { data, isLoading } = useMaintenanceJobs();
  const { lease } = useMyLease();
  const [tab, setTab] = useState<Tab>("open");
  const formOpen = params.get("new") === "1";

  const { open, closed } = useMemo(() => {
    const items = data?.items ?? [];
    const isClosed = (s: string) => s === "COMPLETED" || s === "CANCELLED";
    return {
      open: items.filter((j) => !isClosed(j.status)),
      closed: items.filter((j) => isClosed(j.status)),
    };
  }, [data]);
  const shown = tab === "open" ? open : closed;

  const startNew = () => router.replace("/maintenance?new=1", { scroll: false });
  const closeForm = () => router.replace("/maintenance", { scroll: false });

  return (
    <PullToRefresh onRefresh={() => invalidate("maintenance")}>
      <PageHeader
        title="Maintenance requests"
        description="Report a problem and follow it until it is fixed."
        actions={
          <Button className="hidden md:inline-flex" onClick={startNew}>
            <Plus /> New request
          </Button>
        }
      />
      <div role="tablist" aria-label="Request status" className="mb-4 grid grid-cols-2 gap-2">
        {(
          [
            ["open", `Open (${open.length})`],
            ["closed", `Closed (${closed.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-11 rounded-xl border text-sm font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 ${
              tab === key ? "border-navy-800 bg-navy-800 text-white" : "bg-card text-navy-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="space-y-2 md:grid md:grid-cols-2 md:gap-3 md:space-y-0 lg:grid-cols-3">
        {isLoading ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16 rounded-2xl" />)
        ) : shown.length === 0 ? (
          <Card className="md:col-span-full">
            <EmptyState
              icon={Wrench}
              tone="orange"
              title={tab === "open" ? "No open requests" : "No closed requests"}
              description={
                tab === "open"
                  ? "Tap the plus button when something needs fixing."
                  : "Finished requests will be listed here."
              }
            />
          </Card>
        ) : (
          shown.map((j) => (
            <PortalRow
              key={j.id}
              icon={Wrench}
              tone="orange"
              title={j.title}
              subtitle={`${j.number} · ${formatDate(j.reportedAt)}`}
              trailing={<JobStatusBadge job={j} />}
              href={`/maintenance/${j.id}`}
            />
          ))
        )}
      </div>
      <div className="md:hidden">
        <Fab label="New request" icon={Plus} onClick={startNew} />
      </div>
      <RequestForm
        open={formOpen}
        lease={lease}
        onClose={closeForm}
        onCreated={(id) => router.push(`/maintenance/${id}`)}
      />
    </PullToRefresh>
  );
}

/** The tenant's own maintenance requests. `?new=1` opens the request form. */
export function RequestsView() {
  return (
    <Suspense fallback={null}>
      <RequestsContent />
    </Suspense>
  );
}
