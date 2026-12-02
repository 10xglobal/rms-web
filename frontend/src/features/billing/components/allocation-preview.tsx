import { CircleDollarSign } from "lucide-react";
import { MoneyText } from "@/components/common/money-text";
import { cn } from "@/lib/utils";
import type { AllocationPreview as Preview } from "../lib/allocation";

/** What a payment will clear, line by line, plus any amount kept as account credit. */
export function AllocationPreviewList({
  preview,
  remainingBalanceCents,
}: {
  preview: Preview;
  /** Total still owed on the lease after this payment. */
  remainingBalanceCents: number;
}) {
  return (
    <div className="rounded-2xl border bg-card">
      <ul className="divide-y" aria-label="Allocation preview">
        {preview.lines.map(({ charge, amountCents }) => {
          const clears = amountCents === charge.outstandingCents;
          return (
            <li
              key={`${charge.targetType}-${charge.invoiceId ?? charge.penaltyId}`}
              className="flex items-center justify-between gap-3 p-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium break-words">{charge.label}</p>
                <p
                  className={cn("text-xs", clears ? "text-success-strong" : "text-warning-strong")}
                >
                  {clears ? "Paid in full" : "Partly paid"}
                </p>
              </div>
              <MoneyText cents={amountCents} className="text-sm font-semibold" />
            </li>
          );
        })}
        {preview.unallocatedCents > 0 && (
          <li className="flex items-center justify-between gap-3 bg-info-soft/50 p-3">
            <div className="flex min-w-0 items-center gap-2">
              <CircleDollarSign className="size-4 shrink-0 text-info" />
              <div>
                <p className="text-sm font-medium">Account credit</p>
                <p className="text-xs text-muted-foreground">Kept for future invoices</p>
              </div>
            </div>
            <MoneyText cents={preview.unallocatedCents} className="text-sm font-semibold" />
          </li>
        )}
        {preview.lines.length === 0 && preview.unallocatedCents === 0 && (
          <li className="p-3 text-sm text-muted-foreground">Nothing is allocated yet.</li>
        )}
      </ul>
      <div className="flex items-center justify-between border-t bg-muted/60 px-3 py-2.5 text-sm">
        <span className="text-muted-foreground">Still owed after this payment</span>
        <MoneyText cents={remainingBalanceCents} className="font-semibold" />
      </div>
    </div>
  );
}
