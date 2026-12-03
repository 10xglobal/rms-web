import Link from "next/link";
import { User, Wrench } from "lucide-react";
import { DateText } from "@/components/common/date-text";
import { IconTile } from "@/components/common/icon-tile";
import { MoneyText } from "@/components/common/money-text";
import { StatusBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import type { MaintenanceJob } from "@/lib/api";
import { JOB_STEPS, pipelineKey } from "../lib/jobs";

/** The job status in the words of the timeline (Reported, Assigned, ...), or Cancelled. */
export function JobStatusBadge({ job }: { job: Pick<MaintenanceJob, "status" | "invoiceId"> }) {
  const key = pipelineKey(job);
  const step = JOB_STEPS.find((s) => s.key === key);
  if (!step) return <StatusBadge status="CANCELLED" />;
  return <StatusBadge status={job.status} label={step.label} tone={step.tone} />;
}

/** One job as a card. Used by the board columns and the phone status tabs. */
export function JobCard({ job }: { job: MaintenanceJob }) {
  const closed = job.status === "COMPLETED" || job.status === "CANCELLED";
  return (
    <Link
      href={`/maintenance/${job.id}`}
      className="block rounded-2xl border bg-card p-4 text-left shadow-soft transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 active:bg-muted"
    >
      <div className="flex items-start gap-3">
        <IconTile icon={Wrench} tone="orange" variant="soft" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted-foreground">
            {job.number}, unit {job.unitNo}
          </p>
          <p className="line-clamp-2 text-sm leading-snug font-semibold">{job.title}</p>
        </div>
        <StatusBadge status={job.priority} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
        <span className="inline-flex min-w-0 items-center gap-1">
          <User className="size-3.5 shrink-0" />
          <span className="truncate">{job.assignedToName ?? "Unassigned"}</span>
        </span>
        {job.chargeableToTenant && <Badge tone="amber">Chargeable</Badge>}
        {closed && <JobStatusBadge job={job} />}
        <DateText value={job.reportedAt} className="ml-auto" />
      </div>
      {job.totalCostCents > 0 && (
        <p className="mt-2 flex items-center justify-between border-t pt-2 text-xs text-muted-foreground">
          <span>Cost so far</span>
          <MoneyText cents={job.totalCostCents} className="text-sm font-semibold text-foreground" />
        </p>
      )}
    </Link>
  );
}
