import type {
  Cents,
  InspectionLine,
  InspectionStatus,
  InspectionType,
  ItemCondition,
  Role,
  Signature,
  SignerType,
} from "@/lib/api/types";

export const INSPECTION_TYPE_LABELS: Record<InspectionType, string> = {
  MOVE_IN: "Move-in inspection",
  MOVE_OUT: "Move-out inspection",
};

export const INSPECTION_TYPE_SHORT: Record<InspectionType, string> = {
  MOVE_IN: "Move-in",
  MOVE_OUT: "Move-out",
};

/**
 * Damage charge for one line: the replacement cost for each missing unit, plus one replacement
 * cost when the remaining item is damaged. This mirrors the server rule so the wizard can show
 * a live suggestion. The server recalculates it on every save and stays the authority.
 */
export function suggestDeduction(line: {
  quantityExpected: number;
  quantityFound: number;
  condition: ItemCondition;
  replacementCostCents: Cents;
}): Cents {
  const found = line.condition === "MISSING" ? 0 : line.quantityFound;
  const missing = Math.max(0, line.quantityExpected - found);
  const damaged = line.condition === "DAMAGED" && found > 0 ? 1 : 0;
  return (missing + damaged) * line.replacementCostCents;
}

/** A line the inspector flagged: damaged, missing, or fewer found than expected. */
export function isIssue(
  line: Pick<InspectionLine, "condition" | "quantityExpected" | "quantityFound">,
) {
  return (
    line.condition === "DAMAGED" ||
    line.condition === "MISSING" ||
    line.quantityFound < line.quantityExpected
  );
}

export interface InspectionSummary {
  total: number;
  checked: number;
  issues: number;
  damaged: number;
  missing: number;
  deductionCents: Cents;
}

/** Counts for the review step. `checked` is how many lines the inspector has stepped through. */
export function summarizeLines(
  lines: readonly Pick<
    InspectionLine,
    "id" | "condition" | "quantityExpected" | "quantityFound" | "deductionCents"
  >[],
  checkedIds: ReadonlySet<string>,
): InspectionSummary {
  return {
    total: lines.length,
    checked: lines.filter((l) => checkedIds.has(l.id)).length,
    issues: lines.filter(isIssue).length,
    damaged: lines.filter((l) => l.condition === "DAMAGED").length,
    missing: lines.filter((l) => l.condition === "MISSING" || l.quantityFound < l.quantityExpected)
      .length,
    deductionCents: lines.reduce((sum, l) => sum + l.deductionCents, 0),
  };
}

export interface SignatureState {
  tenant: Signature | null;
  manager: Signature | null;
  complete: boolean;
}

export function signatureState(signatures: readonly Signature[]): SignatureState {
  const tenant = signatures.find((s) => s.signerType === "TENANT") ?? null;
  const manager = signatures.find((s) => s.signerType === "MANAGER") ?? null;
  return { tenant, manager, complete: tenant !== null && manager !== null };
}

/**
 * Who a role may sign for. A tenant signs for themselves. Staff sign as the manager, and may
 * also capture the tenant's signature on their own device when the tenant is present.
 */
export function signerTypesFor(role: Role | undefined): SignerType[] {
  if (role === "TENANT") return ["TENANT"];
  if (role === "SUPER_ADMIN" || role === "MANAGER") return ["MANAGER", "TENANT"];
  return [];
}

/** Staff who may fill in an inspection. Maintenance staff inspect, managers also create them. */
export function canInspect(role: Role | undefined): boolean {
  return role === "SUPER_ADMIN" || role === "MANAGER" || role === "MAINTENANCE";
}

export function canCreateInspection(role: Role | undefined): boolean {
  return role === "SUPER_ADMIN" || role === "MANAGER";
}

/** The checklist can be walked through until the inspection is completed. */
export function isInProgress(status: InspectionStatus): boolean {
  return status === "SCHEDULED" || status === "IN_PROGRESS";
}
