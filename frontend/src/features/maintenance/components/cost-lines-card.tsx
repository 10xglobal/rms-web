"use client";

import { useState } from "react";
import { Hammer, Lock, Package, Plus, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { IconTile } from "@/components/common/icon-tile";
import { MoneyText } from "@/components/common/money-text";
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import { errorMessage, type CostLine, type MaintenanceJobDetail } from "@/lib/api";
import { useRemoveCostLine } from "../hooks/use-maintenance";
import { COST_TYPE_LABELS, summarizeCosts } from "../lib/jobs";
import { CostLineDialog } from "./cost-line-dialog";

/** Labour and material lines with quantity, unit cost and totals. */
export function CostLinesCard({
  job,
  canEdit,
  lockedReason,
}: {
  job: MaintenanceJobDetail;
  /** The role may add and remove lines. */
  canEdit: boolean;
  /** Set when the costs can no longer change, and why. */
  lockedReason: string | null;
}) {
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<CostLine | null>(null);
  const removeLine = useRemoveCostLine();
  const summary = summarizeCosts(job.costLines);
  const editable = canEdit && !lockedReason;

  async function confirmRemove() {
    if (!removing) return;
    try {
      await removeLine.mutateAsync({ id: job.id, lineId: removing.id });
      toast.success("Cost line removed", "The job total is updated.");
    } catch (error) {
      toast.error("Cost line not removed", errorMessage(error));
    }
  }

  return (
    <SectionCard
      title="Costs"
      action={
        editable && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Plus /> Add line
          </Button>
        )
      }
    >
      {lockedReason && (
        <p className="mb-3 flex items-start gap-2 rounded-xl bg-muted px-3 py-2.5 text-xs text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          {lockedReason}
        </p>
      )}
      {job.costLines.length === 0 ? (
        <EmptyState
          icon={Hammer}
          tone="orange"
          title="No costs yet"
          description={
            editable
              ? "Add the labour and material used on this job."
              : "Labour and material appear here once they are recorded."
          }
          className="py-6"
          action={
            editable && (
              <Button onClick={() => setAdding(true)}>
                <Plus /> Add cost line
              </Button>
            )
          }
        />
      ) : (
        <>
          <ul className="divide-y">
            {job.costLines.map((line) => (
              <li key={line.id} className="flex items-start gap-2 py-3 sm:gap-3">
                <IconTile
                  icon={line.type === "LABOUR" ? Hammer : Package}
                  tone={line.type === "LABOUR" ? "orange" : "blue"}
                  variant="soft"
                  size="sm"
                  className="hidden sm:inline-flex"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium break-words">{line.description}</p>
                  <p className="text-xs text-muted-foreground">
                    {COST_TYPE_LABELS[line.type]}, {line.quantity} x{" "}
                    <MoneyText cents={line.unitCostCents} />
                  </p>
                </div>
                <MoneyText cents={line.totalCents} className="text-sm font-semibold" />
                {editable && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="-my-1 -mr-2 text-muted-foreground"
                    aria-label={`Remove ${line.description}`}
                    onClick={() => setRemoving(line)}
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <dl className="mt-1 space-y-1.5 border-t pt-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Labour</dt>
              <dd>
                <MoneyText cents={summary.labourCents} />
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Material</dt>
              <dd>
                <MoneyText cents={summary.materialCents} />
              </dd>
            </div>
            <div className="flex justify-between text-base font-semibold">
              <dt>Total</dt>
              <dd>
                <MoneyText cents={summary.totalCents} />
              </dd>
            </div>
          </dl>
        </>
      )}
      <CostLineDialog jobId={job.id} open={adding} onClose={() => setAdding(false)} />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => !next && setRemoving(null)}
        title="Remove cost line?"
        description={removing ? `${removing.description} will be taken off this job.` : undefined}
        confirmLabel="Remove"
        destructive
        onConfirm={confirmRemove}
      />
    </SectionCard>
  );
}
