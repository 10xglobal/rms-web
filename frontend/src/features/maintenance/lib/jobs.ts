import type { LucideIcon } from "lucide-react";
import { CheckCircle2, ClipboardList, Receipt, UserCheck, Wrench } from "lucide-react";
import type { PipelineStep } from "@/components/common/step-pipeline";
import type {
  Cents,
  CostLine,
  CostLineType,
  MaintenanceJob,
  MaintenancePriority,
  Role,
} from "@/lib/api/types";

export const PRIORITY_LABELS: Record<MaintenancePriority, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
};

export const COST_TYPE_LABELS: Record<CostLineType, string> = {
  LABOUR: "Labour",
  MATERIAL: "Material",
};

/** The status timeline of a job. Cancelled jobs sit outside it. */
export type PipelineKey = "REPORTED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "INVOICED";

export const JOB_STEPS: (PipelineStep & { key: PipelineKey; icon: LucideIcon })[] = [
  { key: "REPORTED", label: "Reported", icon: ClipboardList, tone: "orange" },
  { key: "ASSIGNED", label: "Assigned", icon: UserCheck, tone: "blue" },
  { key: "IN_PROGRESS", label: "In Progress", icon: Wrench, tone: "purple" },
  { key: "COMPLETED", label: "Completed", icon: CheckCircle2, tone: "green" },
  { key: "INVOICED", label: "Invoiced", icon: Receipt, tone: "teal" },
];

type PipelineJob = Pick<MaintenanceJob, "status" | "invoiceId">;

/** Where a job is on the timeline, or null when it was cancelled. */
export function pipelineKey(job: PipelineJob): PipelineKey | null {
  switch (job.status) {
    case "CANCELLED":
      return null;
    case "COMPLETED":
      return job.invoiceId ? "INVOICED" : "COMPLETED";
    case "IN_PROGRESS":
      return "IN_PROGRESS";
    case "APPROVED":
      return "ASSIGNED";
    default:
      return "REPORTED";
  }
}

/** Board columns and mobile status tabs. Completed and cancelled jobs share the last one. */
export type JobGroup = "REPORTED" | "ASSIGNED" | "IN_PROGRESS" | "CLOSED";

export const JOB_GROUPS: {
  key: JobGroup;
  label: string;
  tone: "orange" | "blue" | "purple" | "green";
}[] = [
  { key: "REPORTED", label: "Reported", tone: "orange" },
  { key: "ASSIGNED", label: "Assigned", tone: "blue" },
  { key: "IN_PROGRESS", label: "In progress", tone: "purple" },
  { key: "CLOSED", label: "Closed", tone: "green" },
];

export function jobGroup(job: Pick<MaintenanceJob, "status">): JobGroup {
  switch (job.status) {
    case "COMPLETED":
    case "CANCELLED":
      return "CLOSED";
    case "IN_PROGRESS":
      return "IN_PROGRESS";
    case "APPROVED":
      return "ASSIGNED";
    default:
      return "REPORTED";
  }
}

const PRIORITY_RANK: Record<MaintenancePriority, number> = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

/** Open jobs: urgent first, then oldest first. Closed jobs: newest first. */
export function sortJobs(jobs: MaintenanceJob[], group: JobGroup): MaintenanceJob[] {
  const byDate = (a: MaintenanceJob, b: MaintenanceJob) => a.reportedAt.localeCompare(b.reportedAt);
  return [...jobs].sort((a, b) =>
    group === "CLOSED"
      ? (b.completedAt ?? b.reportedAt).localeCompare(a.completedAt ?? a.reportedAt)
      : PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || byDate(a, b),
  );
}

export function groupJobs(jobs: MaintenanceJob[]): Record<JobGroup, MaintenanceJob[]> {
  const groups: Record<JobGroup, MaintenanceJob[]> = {
    REPORTED: [],
    ASSIGNED: [],
    IN_PROGRESS: [],
    CLOSED: [],
  };
  for (const job of jobs) groups[jobGroup(job)].push(job);
  for (const key of Object.keys(groups) as JobGroup[]) groups[key] = sortJobs(groups[key], key);
  return groups;
}

export interface JobFilters {
  search: string;
  priority: MaintenancePriority | "";
  /** "yes", "no" or "" for any. */
  chargeable: "yes" | "no" | "";
  /** A user id, "none" for unassigned, or "" for anyone. */
  assignee: string;
}

export const NO_FILTERS: JobFilters = { search: "", priority: "", chargeable: "", assignee: "" };

/** Filters behind the sheet. The search box is not counted. */
export function activeFilterCount(filters: JobFilters): number {
  return [filters.priority, filters.chargeable, filters.assignee].filter(Boolean).length;
}

export function filterJobs(jobs: MaintenanceJob[], filters: JobFilters): MaintenanceJob[] {
  const needle = filters.search.trim().toLowerCase();
  return jobs.filter((job) => {
    if (filters.priority && job.priority !== filters.priority) return false;
    if (filters.chargeable && job.chargeableToTenant !== (filters.chargeable === "yes"))
      return false;
    if (filters.assignee === "none") {
      if (job.assignedToId !== null) return false;
    } else if (filters.assignee && job.assignedToId !== filters.assignee) {
      return false;
    }
    if (!needle) return true;
    return [job.number, job.title, job.unitNo, job.tenantName, job.assignedToName]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(needle));
  });
}

/** Quantity x unit cost, rounded to a whole cent. The same rule the API applies to a cost line. */
export function lineTotalCents(quantity: number, unitCostCents: Cents): Cents {
  return Math.round(quantity * unitCostCents);
}

export interface CostSummary {
  labourCents: Cents;
  materialCents: Cents;
  totalCents: Cents;
}

export function summarizeCosts(lines: Pick<CostLine, "type" | "totalCents">[]): CostSummary {
  let labourCents = 0;
  let materialCents = 0;
  for (const line of lines) {
    if (line.type === "LABOUR") labourCents += line.totalCents;
    else materialCents += line.totalCents;
  }
  return { labourCents, materialCents, totalCents: labourCents + materialCents };
}

type ActionJob = Pick<
  MaintenanceJob,
  "status" | "invoiceId" | "chargeableToTenant" | "leaseId" | "totalCostCents"
>;

export type JobAction = "ASSIGN" | "START" | "COMPLETE" | "INVOICE" | "VIEW_INVOICE";

/** Costs cannot change once an invoice exists or the job is cancelled. */
export function costsLocked(job: Pick<MaintenanceJob, "status" | "invoiceId">): boolean {
  return job.status === "CANCELLED" || job.invoiceId !== null;
}

/** A completed, chargeable job with a lease and costs, and no invoice yet. */
export function canInvoice(job: ActionJob): boolean {
  return (
    job.status === "COMPLETED" &&
    job.chargeableToTenant &&
    job.leaseId !== null &&
    job.totalCostCents > 0 &&
    job.invoiceId === null
  );
}

/** The one primary action of the job screen for this role, or null when there is none. */
export function primaryAction(job: ActionJob, role: Role | undefined): JobAction | null {
  const manages = role === "SUPER_ADMIN" || role === "MANAGER";
  const works = manages || role === "MAINTENANCE";
  switch (job.status) {
    case "REQUESTED":
      return manages ? "ASSIGN" : null;
    case "APPROVED":
      return works ? "START" : null;
    case "IN_PROGRESS":
      return works ? "COMPLETE" : null;
    case "COMPLETED":
      if (job.invoiceId) {
        return role === "SUPER_ADMIN" || role === "MANAGER" || role === "ACCOUNTANT"
          ? "VIEW_INVOICE"
          : null;
      }
      return (role === "SUPER_ADMIN" || role === "ACCOUNTANT") && canInvoice(job)
        ? "INVOICE"
        : null;
    default:
      return null;
  }
}
