"use client";

import Link from "next/link";
import { AlertCircle, FileText, XCircle } from "lucide-react";
import { BackLink } from "@/components/common/back-link";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { InfoList } from "@/components/common/info-list";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { SectionCard } from "@/components/common/section-card";
import { StepPipeline } from "@/components/common/step-pipeline";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { JobPhotos } from "@/features/maintenance/components/job-photos";
import { JobStatusBadge } from "@/features/maintenance/components/job-card";
import { useMaintenanceJob } from "@/features/maintenance/hooks/use-maintenance";
import { JOB_STEPS, PRIORITY_LABELS, pipelineKey } from "@/features/maintenance/lib/jobs";
import { ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";

/** Tenants never see an Invoiced step, a finished request ends at Completed. */
const TENANT_STEPS = JOB_STEPS.filter((s) => s.key !== "INVOICED");

/** One of the tenant's requests: progress, what they reported, photos and who is on it. */
export function RequestDetail({ id }: { id: string }) {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  const { data: job, isLoading, isError, error, refetch } = useMaintenanceJob(id);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    );
  }
  if (isError || !job) {
    const blocked = error instanceof ApiError && (error.status === 403 || error.status === 404);
    return (
      <Card>
        <EmptyState
          icon={AlertCircle}
          tone="red"
          title={blocked ? "Request not found" : "Could not load this request"}
          description={
            blocked
              ? "This request does not exist or is not yours."
              : error
                ? errorMessage(error)
                : "Try again in a moment."
          }
          action={
            blocked ? (
              <Button asChild>
                <Link href="/maintenance">Back to requests</Link>
              </Button>
            ) : (
              <Button onClick={() => refetch()}>Retry</Button>
            )
          }
        />
      </Card>
    );
  }

  const key = pipelineKey(job);
  const cancelled = key === null;
  const current = key === "INVOICED" ? "COMPLETED" : (key ?? "REPORTED");
  const mine = job.requestedById === user?.id;
  const canAddPhotos = mine && job.status !== "COMPLETED" && job.status !== "CANCELLED";

  return (
    <PullToRefresh onRefresh={() => invalidate("maintenance")}>
      <BackLink href="/maintenance" label="Requests" />
      <PageHeader
        title={job.title}
        badge={<JobStatusBadge job={job} />}
        description={`${job.number}, unit ${job.unitNo}`}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <SectionCard title="Progress">
            {cancelled ? (
              <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <XCircle className="size-5" /> This request was cancelled.
              </p>
            ) : (
              <StepPipeline steps={TENANT_STEPS} current={current} />
            )}
          </SectionCard>
          <SectionCard title="What you reported">
            <p className="text-sm break-words whitespace-pre-line">{job.description}</p>
          </SectionCard>
          <JobPhotos job={job} canAdd={canAddPhotos} />
        </div>
        <div className="min-w-0 space-y-4">
          <SectionCard title="Details">
            <InfoList
              className="grid-cols-2 md:grid-cols-2"
              items={[
                { label: "Reported", value: <DateText value={job.reportedAt} /> },
                { label: "Priority", value: PRIORITY_LABELS[job.priority] },
                { label: "Assigned to", value: job.assignedToName ?? "Not assigned yet" },
                {
                  label: "Completed",
                  value: job.completedAt ? <DateText value={job.completedAt} /> : null,
                },
              ]}
            />
          </SectionCard>
          {job.invoiceId && (
            <SectionCard title="Charge">
              <Button asChild variant="outline" className="w-full">
                <Link href={`/billing/invoices/${job.invoiceId}`}>
                  <FileText /> View invoice
                </Link>
              </Button>
            </SectionCard>
          )}
        </div>
      </div>
    </PullToRefresh>
  );
}
