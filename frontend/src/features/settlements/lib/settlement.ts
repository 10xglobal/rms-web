import type {
  Cents,
  DepositSettlement,
  InspectionStatus,
  LeaseStatus,
  Role,
  SettlementStatus,
} from "@/lib/api/types";

export interface SettlementFigures {
  depositCents: Cents;
  outstandingRentCents: Cents;
  penaltiesCents: Cents;
  maintenanceCents: Cents;
  damagesCents: Cents;
}

/** Everything taken off the deposit. */
export function totalDeductionsCents(f: SettlementFigures): Cents {
  return f.outstandingRentCents + f.penaltiesCents + f.maintenanceCents + f.damagesCents;
}

/**
 * Deposit minus outstanding rent, late penalties, maintenance charges and damage charges.
 * Negative means the tenant owes a balance. Integer cents only.
 */
export function refundCents(f: SettlementFigures): Cents {
  return f.depositCents - totalDeductionsCents(f);
}

export type SettlementOutcome = "REFUND" | "BALANCE_DUE" | "NIL";

export interface OutcomeSummary {
  outcome: SettlementOutcome;
  label: string;
  /** Always positive, the amount to pay out or to collect. */
  amountCents: Cents;
}

export function describeOutcome(refund: Cents): OutcomeSummary {
  if (refund > 0) return { outcome: "REFUND", label: "Refund to tenant", amountCents: refund };
  if (refund < 0)
    return { outcome: "BALANCE_DUE", label: "Balance due from tenant", amountCents: -refund };
  return { outcome: "NIL", label: "Nothing to refund or collect", amountCents: 0 };
}

export interface BreakdownRow {
  key: "deposit" | "rent" | "penalties" | "maintenance" | "damages" | "result";
  label: string;
  /** "minus" rows are taken off the deposit. */
  kind: "start" | "minus" | "result";
  cents: Cents;
}

/** The rows of the formula in the order the statement prints them. */
export function breakdownRows(s: SettlementFigures & { refundCents: Cents }): BreakdownRow[] {
  const result = describeOutcome(s.refundCents);
  return [
    { key: "deposit", label: "Security deposit held", kind: "start", cents: s.depositCents },
    { key: "rent", label: "Outstanding rent", kind: "minus", cents: s.outstandingRentCents },
    { key: "penalties", label: "Late penalties", kind: "minus", cents: s.penaltiesCents },
    { key: "maintenance", label: "Maintenance charges", kind: "minus", cents: s.maintenanceCents },
    { key: "damages", label: "Damage charges", kind: "minus", cents: s.damagesCents },
    { key: "result", label: result.label, kind: "result", cents: s.refundCents },
  ];
}

/** Same keys and order as MOVE_OUT_STEPS in the StepPipeline component. */
export const MOVE_OUT_STEP_KEYS = [
  "INSPECTION",
  "COMPARISON",
  "DEDUCTIONS",
  "SIGNATURES",
  "SETTLEMENT",
] as const;
export type MoveOutStepKey = (typeof MOVE_OUT_STEP_KEYS)[number];

export interface MoveOutState {
  leaseStatus: LeaseStatus;
  inspection: { status: InspectionStatus } | null;
  settlement: { status: SettlementStatus; signatureCount: number } | null;
}

/**
 * Where a move-out stands.
 * Inspection: the checklist is being filled in (or not started).
 * Comparison: inspection completed, staff review the changes and adjust deductions, both sign.
 * Deductions: inspection signed, the settlement is calculated and checked.
 * Signatures: the settlement is out for signatures.
 * Settlement: signed and waiting for approval, or approved and closed.
 */
export function moveOutStep(state: MoveOutState): MoveOutStepKey {
  const { inspection, settlement } = state;
  if (settlement) {
    if (settlement.status === "PENDING_APPROVAL" || settlement.status === "APPROVED") {
      return "SETTLEMENT";
    }
    if (settlement.status === "COMPLETED") return "SETTLEMENT";
    return settlement.signatureCount > 0 ? "SIGNATURES" : "DEDUCTIONS";
  }
  if (!inspection || inspection.status === "SCHEDULED" || inspection.status === "IN_PROGRESS") {
    return "INSPECTION";
  }
  return inspection.status === "SIGNED" ? "DEDUCTIONS" : "COMPARISON";
}

export type NextAction =
  | "START_INSPECTION"
  | "CONTINUE_INSPECTION"
  | "SIGN_INSPECTION"
  | "CALCULATE"
  | "SIGN_SETTLEMENT"
  | "APPROVE"
  | "COMPLETE"
  | "PRINT"
  | null;

/** The one thing the viewer should do next, used for the sticky action bar. */
export function nextAction(input: {
  role: Role | undefined;
  leaseStatus: LeaseStatus;
  inspection: { status: InspectionStatus; tenantSigned: boolean; managerSigned: boolean } | null;
  settlement: {
    status: SettlementStatus;
    tenantSigned: boolean;
    managerSigned: boolean;
  } | null;
}): NextAction {
  const { role, inspection, settlement } = input;
  const staff = role === "SUPER_ADMIN" || role === "MANAGER";
  const tenant = role === "TENANT";
  const mySigned = (s: { tenantSigned: boolean; managerSigned: boolean }) =>
    tenant ? s.tenantSigned : s.managerSigned;

  if (settlement) {
    if (settlement.status === "COMPLETED") return "PRINT";
    if (settlement.status === "APPROVED") {
      return staff || role === "ACCOUNTANT" ? "COMPLETE" : null;
    }
    if (settlement.status === "PENDING_APPROVAL") return staff ? "APPROVE" : null;
    // Draft: waiting for signatures.
    return (staff || tenant) && !mySigned(settlement) ? "SIGN_SETTLEMENT" : null;
  }
  if (input.leaseStatus !== "MOVE_OUT") return null;
  if (!inspection) return staff ? "START_INSPECTION" : null;
  if (inspection.status === "SCHEDULED" || inspection.status === "IN_PROGRESS") {
    return staff || role === "MAINTENANCE" ? "CONTINUE_INSPECTION" : null;
  }
  if (inspection.status === "COMPLETED") {
    return (staff || tenant) && !mySigned(inspection) ? "SIGN_INSPECTION" : null;
  }
  return staff ? "CALCULATE" : null;
}

export function isOpen(settlement: Pick<DepositSettlement, "status">): boolean {
  return settlement.status === "DRAFT" || settlement.status === "PENDING_APPROVAL";
}
