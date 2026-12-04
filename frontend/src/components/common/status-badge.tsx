import { Badge } from "@/components/ui/badge";
import type { Tone } from "@/components/ui/tones";

interface StatusDefinition {
  label: string;
  tone: Tone;
}

/**
 * One registry for every status in the product so the same state always has the
 * same colour: green paid and occupied, orange due soon and pending, red overdue,
 * grey draft. Add new statuses here.
 */
export const STATUS_REGISTRY: Record<string, StatusDefinition> = {
  // Invoices
  DRAFT: { label: "Draft", tone: "slate" },
  SENT: { label: "Sent", tone: "blue" },
  PARTLY_PAID: { label: "Partly paid", tone: "orange" },
  PAID: { label: "Paid", tone: "green" },
  OVERDUE: { label: "Overdue", tone: "red" },
  VOID: { label: "Void", tone: "slate" },
  // Penalties
  ACCRUED: { label: "Accrued", tone: "orange" },
  WAIVED: { label: "Waived", tone: "purple" },
  // Units
  OCCUPIED: { label: "Occupied", tone: "green" },
  VACANT: { label: "Vacant", tone: "blue" },
  MOVING_OUT: { label: "Moving out", tone: "orange" },
  MAINTENANCE: { label: "Maintenance", tone: "orange" },
  RESERVED: { label: "Reserved", tone: "purple" },
  // Tenants and leases
  ACTIVE: { label: "Active", tone: "green" },
  NOTICE: { label: "Notice given", tone: "orange" },
  PROSPECT: { label: "Prospect", tone: "purple" },
  MOVE_OUT: { label: "Moving out", tone: "orange" },
  EXPIRED: { label: "Expired", tone: "red" },
  CLOSED: { label: "Closed", tone: "slate" },
  FORMER: { label: "Former", tone: "slate" },
  EXPIRING: { label: "Expiring", tone: "orange" },
  ENDED: { label: "Ended", tone: "slate" },
  // Ledger entry types
  INVOICE: { label: "Invoice", tone: "blue" },
  PENALTY: { label: "Penalty", tone: "red" },
  PAYMENT: { label: "Payment", tone: "green" },
  WAIVER: { label: "Waiver", tone: "purple" },
  ADJUSTMENT: { label: "Adjustment", tone: "slate" },
  REVERSAL: { label: "Reversal", tone: "orange" },
  CREDIT_APPLIED: { label: "Credit applied", tone: "green" },
  // Payments and receipts
  POSTED: { label: "Posted", tone: "green" },
  REVERSED: { label: "Reversed", tone: "red" },
  ISSUED: { label: "Issued", tone: "green" },
  // Inventory conditions
  NEW: { label: "New", tone: "blue" },
  GOOD: { label: "Good", tone: "green" },
  FAIR: { label: "Fair", tone: "orange" },
  POOR: { label: "Poor", tone: "orange" },
  DAMAGED: { label: "Damaged", tone: "red" },
  MISSING: { label: "Missing", tone: "red" },
  // Maintenance priorities
  LOW: { label: "Low", tone: "slate" },
  MEDIUM: { label: "Medium", tone: "blue" },
  HIGH: { label: "High", tone: "orange" },
  URGENT: { label: "Urgent", tone: "red" },
  // Generic workflow
  PENDING: { label: "Pending", tone: "orange" },
  PENDING_APPROVAL: { label: "Pending approval", tone: "orange" },
  REQUESTED: { label: "Requested", tone: "orange" },
  APPROVED: { label: "Approved", tone: "blue" },
  SCHEDULED: { label: "Scheduled", tone: "blue" },
  SIGNED: { label: "Signed", tone: "green" },
  DELIVERED: { label: "Delivered", tone: "green" },
  FAILED: { label: "Failed", tone: "red" },
  QUEUED: { label: "Queued", tone: "slate" },
  READ: { label: "Read", tone: "slate" },
  DISABLED: { label: "Disabled", tone: "slate" },
  IN_PROGRESS: { label: "In progress", tone: "blue" },
  COMPLETED: { label: "Completed", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "slate" },
  REJECTED: { label: "Rejected", tone: "red" },
};

export interface StatusBadgeProps {
  status: string;
  /** Override the registry label. */
  label?: string;
  /** Override the registry tone. */
  tone?: Tone;
  className?: string;
}

export function StatusBadge({ status, label, tone, className }: StatusBadgeProps) {
  const known = STATUS_REGISTRY[status];
  const fallbackLabel = status
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
  return (
    <Badge dot tone={tone ?? known?.tone ?? "slate"} className={className}>
      {label ?? known?.label ?? fallbackLabel}
    </Badge>
  );
}
