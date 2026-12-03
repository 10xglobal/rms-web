"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FilePlus2,
  Loader2,
  Play,
  Receipt,
  UserPlus,
  Wrench,
  XCircle,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { BackLink } from "@/components/common/back-link";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { StickyActionBar } from "@/components/common/fab";
import { InfoList } from "@/components/common/info-list";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { StepPipeline } from "@/components/common/step-pipeline";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { errorMessage, type Id, type MaintenanceJobDetail } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { useInvoice } from "@/features/billing/hooks/use-invoices";
import {
  useCompleteMaintenanceJob,
  useGenerateMaintenanceInvoice,
  useMaintenanceJob,
  useUpdateMaintenanceJob,
} from "../hooks/use-maintenance";
import { JOB_STEPS, costsLocked, pipelineKey, primaryAction, type JobAction } from "../lib/jobs";
import { AssignDialog } from "./assign-dialog";
import { CostLinesCard } from "./cost-lines-card";
import { JobStatusBadge } from "./job-card";
import { JobPhotos } from "./job-photos";

const ACTIONS: Record<JobAction, { label: string; icon: typeof Play }> = {
  ASSIGN: { label: "Assign technician", icon: UserPlus },
  START: { label: "Start work", icon: Play },
  COMPLETE: { label: "Mark completed", icon: CheckCircle2 },
  INVOICE: { label: "Generate invoice", icon: FilePlus2 },
  VIEW_INVOICE: { label: "View invoice", icon: Receipt },
};

function InvoiceStatus({ invoiceId }: { invoiceId: Id }) {
  const invoice = useInvoice(invoiceId);
  if (!invoice.data) return <Skeleton className="h-5 w-40" />;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link
        href={`/billing/invoices/${invoiceId}`}
        className="inline-flex min-h-11 items-center text-sm font-semibold text-info underline-offset-4 hover:underline"
      >
        {invoice.data.number}
      </Link>
      <StatusBadge status={invoice.data.status} />
      <MoneyText cents={invoice.data.amountCents} className="ml-auto text-sm font-semibold" />
    </div>
  );
}

function InvoiceCard({ job, role }: { job: MaintenanceJobDetail; role: string | undefined }) {
  const canSee = role === "SUPER_ADMIN" || role === "MANAGER" || role === "ACCOUNTANT";
  let body: ReactNode;
  if (job.invoiceId) {
    body = canSee ? (
      <InvoiceStatus invoiceId={job.invoiceId} />
    ) : (
      <p className="text-sm text-muted-foreground">The tenant has been invoiced for this job.</p>
    );
  } else if (job.status === "COMPLETED") {
    body = (
      <p className="text-sm text-muted-foreground">
        {job.totalCostCents > 0
          ? "No invoice yet. A super admin or accountant can generate it."
          : "There are no costs to invoice. Add cost lines first."}
      </p>
    );
  } else {
    body = (
      <p className="text-sm text-muted-foreground">
        The tenant is invoiced for the costs when the job is completed.
      </p>
    );
  }
  return <SectionCard title="Tenant invoice">{body}</SectionCard>;
}

export function JobDetail({ id }: { id: Id }) {
  const router = useRouter();
  const invalidate = useInvalidate();
  const { user } = useAuth();
  const role = user?.role;
  const { data: job, isLoading, isError } = useMaintenanceJob(id);
  const update = useUpdateMaintenanceJob();
  const complete = useCompleteMaintenanceJob();
  const generate = useGenerateMaintenanceInvoice();
  const [assignOpen, setAssignOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (isError || !job) {
    return (
      <>
        <BackLink href="/maintenance" label="Maintenance" />
        <SectionCard>
          <EmptyState
            icon={Wrench}
            tone="orange"
            title="Job not found"
            description="It may have been removed, or it is not assigned to you."
          />
        </SectionCard>
      </>
    );
  }

  const manages = role === "SUPER_ADMIN" || role === "MANAGER";
  const staff = manages || role === "MAINTENANCE";
  const cancelled = job.status === "CANCELLED";
  const completed = job.status === "COMPLETED";
  const open = !cancelled && !completed;
  const key = pipelineKey(job);
  const action = primaryAction(job, role);
  const busy = update.isPending || complete.isPending || generate.isPending;

  const lockedReason = !costsLocked(job)
    ? null
    : cancelled
      ? "This job was cancelled, so its costs can no longer change."
      : "The tenant invoice has been issued, so the costs are locked.";

  async function run(next: JobAction) {
    if (!job) return;
    try {
      if (next === "ASSIGN") setAssignOpen(true);
      else if (next === "COMPLETE") setCompleteOpen(true);
      else if (next === "VIEW_INVOICE" && job.invoiceId)
        router.push(`/billing/invoices/${job.invoiceId}`);
      else if (next === "START") {
        await update.mutateAsync({ id: job.id, body: { status: "IN_PROGRESS" } });
        toast.success("Work started", "The job is now in progress.");
      } else if (next === "INVOICE") {
        const invoice = await generate.mutateAsync(job.id);
        toast.success("Invoice generated", `Invoice ${invoice.number} was added for the tenant.`);
      }
    } catch (error) {
      toast.error("Job not updated", errorMessage(error));
    }
  }

  async function confirmComplete() {
    if (!job) return;
    try {
      await complete.mutateAsync(job.id);
      toast.success("Job completed", "The job is marked as done.");
    } catch (error) {
      toast.error("Job not updated", errorMessage(error));
    }
  }

  async function confirmCancel() {
    if (!job) return;
    try {
      await update.mutateAsync({ id: job.id, body: { status: "CANCELLED" } });
      toast.success("Job cancelled", "The job is closed without work.");
    } catch (error) {
      toast.error("Job not updated", errorMessage(error));
    }
  }

  async function toggleChargeable(next: boolean) {
    if (!job) return;
    try {
      await update.mutateAsync({ id: job.id, body: { chargeableToTenant: next } });
      toast.success(
        next ? "Charged to the tenant" : "Not charged to the tenant",
        next ? "The cost will be invoiced to the tenant." : "The cost stays with the owner.",
      );
    } catch (error) {
      toast.error("Job not updated", errorMessage(error));
    }
  }

  const ActionIcon = action ? ACTIONS[action].icon : null;
  const actionButton = (className?: string, size: "default" | "lg" = "default") =>
    action &&
    ActionIcon && (
      <Button size={size} className={className} disabled={busy} onClick={() => void run(action)}>
        {busy ? <Loader2 className="animate-spin" /> : <ActionIcon />}
        {ACTIONS[action].label}
      </Button>
    );

  const completeText = job.chargeableToTenant
    ? job.leaseId && job.totalCostCents > 0
      ? "The costs are locked and a maintenance invoice is raised to the tenant."
      : "The costs are locked. There is nothing to invoice yet."
    : job.totalCostCents > 0
      ? "The costs are locked and posted to expenses as Repairs."
      : "The costs are locked. No costs have been recorded.";

  const chargeableLocked = !open || !manages || (!job.leaseId && !job.chargeableToTenant);

  return (
    <PullToRefresh onRefresh={() => invalidate("maintenance")}>
      <BackLink href="/maintenance" label={role === "MAINTENANCE" ? "My jobs" : "Maintenance"} />
      <PageHeader
        title={job.title}
        badge={<JobStatusBadge job={job} />}
        description={`${job.number}, unit ${job.unitNo}`}
        actions={actionButton("hidden lg:inline-flex")}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <SectionCard title="Progress">
            {cancelled ? (
              <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <XCircle className="size-5" /> This job was cancelled.
              </p>
            ) : (
              <StepPipeline steps={JOB_STEPS} current={key ?? "REPORTED"} />
            )}
          </SectionCard>
          <SectionCard title="Problem">
            <p className="text-sm break-words whitespace-pre-line">{job.description}</p>
          </SectionCard>
          <CostLinesCard job={job} canEdit={staff} lockedReason={lockedReason} />
          <JobPhotos job={job} canAdd={staff && !cancelled} />
        </div>
        <div className="min-w-0 space-y-4">
          <SectionCard title="Details">
            <InfoList
              className="grid-cols-2 md:grid-cols-2"
              items={[
                {
                  label: "Unit",
                  value: (
                    <Link href={`/units/${job.unitId}`} className="text-info underline">
                      {job.unitNo}
                    </Link>
                  ),
                },
                { label: "Tenant", value: job.tenantName },
                { label: "Priority", value: <StatusBadge status={job.priority} /> },
                { label: "Reported", value: <DateText value={job.reportedAt} /> },
                { label: "Assigned to", value: job.assignedToName ?? "Unassigned" },
                {
                  label: "Completed",
                  value: job.completedAt ? <DateText value={job.completedAt} /> : null,
                },
              ]}
            />
            {manages && open && (
              <Button
                variant="outline"
                className="mt-4 w-full"
                disabled={busy}
                onClick={() => setAssignOpen(true)}
              >
                <UserPlus /> {job.assignedToId ? "Change assignee" : "Assign technician"}
              </Button>
            )}
            <div className="mt-4 flex items-center justify-between gap-4 border-t pt-4">
              <div className="min-w-0">
                <p id="chargeable-label" className="text-sm font-medium">
                  Chargeable to tenant
                </p>
                <p className="text-xs text-muted-foreground">
                  {!job.leaseId && !job.chargeableToTenant
                    ? "The unit has no active tenant to bill."
                    : !open
                      ? "Fixed once the job is closed."
                      : !manages
                        ? "Set by the manager."
                        : "Invoice the tenant for labour and material."}
                </p>
              </div>
              <Switch
                aria-labelledby="chargeable-label"
                checked={job.chargeableToTenant}
                disabled={chargeableLocked || busy}
                onCheckedChange={(next) => void toggleChargeable(next)}
              />
            </div>
          </SectionCard>
          <InvoiceCard job={job} role={role} />
          {manages && open && (
            <Button
              variant="ghost"
              className="w-full text-danger-strong hover:bg-danger-soft"
              disabled={busy}
              onClick={() => setCancelOpen(true)}
            >
              <XCircle /> Cancel job
            </Button>
          )}
        </div>
      </div>

      {action && (
        <StickyActionBar className="mt-4 lg:hidden">
          {actionButton(undefined, "lg")}
        </StickyActionBar>
      )}

      <AssignDialog job={job} open={assignOpen} onClose={() => setAssignOpen(false)} />
      <ConfirmDialog
        open={completeOpen}
        onOpenChange={setCompleteOpen}
        title="Mark this job completed?"
        description={completeText}
        confirmLabel="Complete job"
        onConfirm={confirmComplete}
      />
      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel this job?"
        description="A cancelled job cannot be reopened and its costs stay locked."
        confirmLabel="Cancel job"
        cancelLabel="Keep job"
        destructive
        onConfirm={confirmCancel}
      />
    </PullToRefresh>
  );
}
