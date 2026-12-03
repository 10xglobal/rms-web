"use client";

import { useEffect, useState } from "react";
import { ArrowRightLeft, Loader2, RotateCcw } from "lucide-react";
import { toast } from "@/lib/toast";
import { EmptyState } from "@/components/common/empty-state";
import { MoneyInput } from "@/components/common/money-input";
import { MoneyText } from "@/components/common/money-text";
import { CardListSkeleton } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Tone } from "@/components/ui/tones";
import {
  errorMessage,
  type ComparisonChange,
  type Id,
  type InspectionComparisonLine,
  type InspectionLine,
} from "@/lib/api";
import { cn, formatCentsPlain, parseMoneyToCents } from "@/lib/utils";
import { useInspectionComparison, useUpdateInspectionLine } from "../hooks/use-inventory";
import { groupByCategory } from "../lib/inventory";

const CHANGE: Record<ComparisonChange, { label: string; tone: Tone; row: string }> = {
  UNCHANGED: { label: "No change", tone: "slate", row: "" },
  BETTER: { label: "Improved", tone: "green", row: "border-l-4 border-l-success" },
  WORSE: { label: "Worn", tone: "orange", row: "border-l-4 border-l-warning bg-warning-soft/30" },
  DAMAGED: { label: "Damaged", tone: "red", row: "border-l-4 border-l-danger bg-danger-soft/30" },
  MISSING: { label: "Missing", tone: "red", row: "border-l-4 border-l-danger bg-danger-soft/30" },
};

function State({
  label,
  quantity,
  condition,
}: {
  label: string;
  quantity: number;
  condition: InspectionComparisonLine["moveInCondition"];
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground md:hidden">{label}</p>
      <div className="mt-0.5 flex flex-wrap items-center gap-2 md:mt-0">
        <span className="tabular text-sm font-medium">Qty {quantity}</span>
        <StatusBadge status={condition} />
      </div>
    </div>
  );
}

function DeductionCell({
  line,
  inspectionId,
  lineId,
  editable,
}: {
  line: InspectionComparisonLine;
  inspectionId: Id;
  /** The inspection line to patch, null when it cannot be found. */
  lineId: Id | null;
  editable: boolean;
}) {
  const update = useUpdateInspectionLine();
  const applied = formatCentsPlain(line.appliedDeductionCents);
  const [text, setText] = useState(applied);
  useEffect(() => setText(applied), [applied]);
  const cents = parseMoneyToCents(text);
  const invalid = cents === null || cents < 0;
  const overridden = line.appliedDeductionCents !== line.suggestedDeductionCents;

  async function save(next: number) {
    if (!lineId || next === line.appliedDeductionCents) return;
    try {
      await update.mutateAsync({ id: inspectionId, lineId, body: { deductionCents: next } });
    } catch (error) {
      setText(applied);
      toast.error("Deduction not saved", errorMessage(error));
    }
  }

  if (!editable || !lineId) {
    return (
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground md:hidden">Deduction</p>
        <MoneyText cents={line.appliedDeductionCents} className="text-sm font-semibold" />
        {overridden && (
          <p className="text-xs text-muted-foreground">
            Suggested <MoneyText cents={line.suggestedDeductionCents} />
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="min-w-0 space-y-1">
      <label
        htmlFor={`deduction-${line.itemId}`}
        className="text-xs text-muted-foreground md:sr-only"
      >
        Deduction
      </label>
      <div className="flex items-center gap-1.5">
        <MoneyInput
          id={`deduction-${line.itemId}`}
          value={text}
          aria-invalid={invalid}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (cents === null || cents < 0) setText(applied);
            else void save(cents);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        {update.isPending && <Loader2 className="size-4 shrink-0 animate-spin" />}
      </div>
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        Suggested <MoneyText cents={line.suggestedDeductionCents} />
        {overridden && (
          <Button
            type="button"
            variant="link"
            className="h-auto min-h-0 text-xs"
            onClick={() => void save(line.suggestedDeductionCents)}
          >
            <RotateCcw className="size-3" /> Use suggestion
          </Button>
        )}
      </p>
    </div>
  );
}

/**
 * Move-in against move-out, item by item. Each item is a card on phones (move-in stacked above
 * move-out) and a row from md. Changes are highlighted. When `editable`, staff can overrule the
 * suggested deduction of each item.
 */
export function ComparisonView({
  inspectionId,
  lines,
  editable,
}: {
  /** The move-out inspection. */
  inspectionId: Id;
  /** Its lines, used to find the line behind each compared item. */
  lines: readonly InspectionLine[];
  editable: boolean;
}) {
  const { data, isLoading, isError } = useInspectionComparison(inspectionId);

  if (isLoading) return <CardListSkeleton rows={3} />;
  if (isError || !data) {
    return (
      <EmptyState
        icon={ArrowRightLeft}
        tone="purple"
        title="Comparison unavailable"
        description="It is only available for a move-out inspection."
      />
    );
  }
  const groups = groupByCategory(data.lines);
  const changed = data.lines.filter((l) => l.change !== "UNCHANGED").length;

  return (
    <div className="space-y-4">
      {!data.moveInInspectionId && (
        <p className="rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-warning-strong">
          There is no move-in inspection for this lease, so the unit inventory is the baseline.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {changed === 0
          ? "Nothing changed since move-in."
          : `${changed} of ${data.lines.length} items changed since move-in.`}
      </p>
      <div
        aria-hidden="true"
        className="hidden gap-4 px-4 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[1.4fr_1fr_1fr_1.1fr]"
      >
        <span>Item</span>
        <span>At move-in</span>
        <span>At move-out</span>
        <span>Deduction</span>
      </div>
      {groups.map((group) => (
        <section key={group.category} aria-label={group.label} className="space-y-2">
          <h3 className="text-sm font-semibold text-navy-800">{group.label}</h3>
          <ul className="space-y-2">
            {group.items.map((line) => {
              const change = CHANGE[line.change];
              const lineId = lines.find((l) => l.itemId === line.itemId)?.id ?? null;
              return (
                <li
                  key={line.itemId}
                  className={cn(
                    "grid gap-3 rounded-2xl border bg-card p-3 md:grid-cols-[1.4fr_1fr_1fr_1.1fr] md:items-center md:gap-4 md:p-4",
                    change.row,
                  )}
                >
                  <div className="flex min-w-0 items-start justify-between gap-2 md:block">
                    <p className="text-sm font-semibold break-words">{line.itemName}</p>
                    <Badge tone={change.tone} dot className="shrink-0 md:mt-1">
                      {change.label}
                    </Badge>
                  </div>
                  <State
                    label="At move-in"
                    quantity={line.moveInQuantity}
                    condition={line.moveInCondition}
                  />
                  <State
                    label="At move-out"
                    quantity={line.moveOutQuantity}
                    condition={line.moveOutCondition}
                  />
                  <DeductionCell
                    line={line}
                    inspectionId={inspectionId}
                    lineId={lineId}
                    editable={editable}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <dl className="space-y-1.5 rounded-2xl bg-muted/60 p-4 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Suggested deductions</dt>
          <dd>
            <MoneyText cents={data.totalSuggestedCents} />
          </dd>
        </div>
        <div className="flex justify-between gap-3 text-base font-semibold">
          <dt>Charged to the tenant</dt>
          <dd>
            <MoneyText cents={data.totalAppliedCents} />
          </dd>
        </div>
      </dl>
    </div>
  );
}
