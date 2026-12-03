import { Minus } from "lucide-react";
import { MoneyText } from "@/components/common/money-text";
import { cn } from "@/lib/utils";
import { breakdownRows, describeOutcome, type SettlementFigures } from "../lib/settlement";

const HINTS: Record<string, string> = {
  rent: "Unpaid rent invoices",
  penalties: "Late penalties not yet paid or waived",
  maintenance: "Unpaid maintenance invoices",
  damages: "From the move-out inspection",
};

/**
 * The settlement formula, one line per term: deposit, minus each charge, equals the refund or
 * the balance due. The result row is green for a refund and red for a balance due.
 */
export function SettlementBreakdown({
  settlement,
}: {
  settlement: SettlementFigures & { refundCents: number };
}) {
  const rows = breakdownRows(settlement);
  const outcome = describeOutcome(settlement.refundCents);
  return (
    <div>
      <ul className="divide-y rounded-2xl border bg-card">
        {rows.slice(0, -1).map((row) => (
          <li key={row.key} className="flex items-center gap-3 px-4 py-3">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold",
                row.kind === "minus"
                  ? "bg-danger-soft text-danger-strong"
                  : "bg-info-soft text-info-strong",
              )}
            >
              {row.kind === "minus" ? <Minus className="size-4" /> : "Rs"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">
                {row.kind === "minus" ? `Minus ${row.label.toLowerCase()}` : row.label}
              </span>
              {HINTS[row.key] && (
                <span className="block text-xs text-muted-foreground">{HINTS[row.key]}</span>
              )}
            </span>
            <MoneyText
              cents={row.cents}
              className={cn(
                "text-sm font-semibold",
                row.kind === "minus" && row.cents > 0 && "text-danger-strong",
              )}
            />
          </li>
        ))}
      </ul>
      <div
        role="status"
        className={cn(
          "mt-3 flex items-center justify-between gap-3 rounded-2xl px-4 py-4",
          outcome.outcome === "REFUND" && "bg-success-soft text-success-strong",
          outcome.outcome === "BALANCE_DUE" && "bg-danger-soft text-danger-strong",
          outcome.outcome === "NIL" && "bg-muted text-foreground",
        )}
      >
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wide uppercase opacity-80">Equals</p>
          <p className="text-sm font-semibold">{outcome.label}</p>
        </div>
        <MoneyText cents={outcome.amountCents} className="text-xl font-bold md:text-2xl" />
      </div>
    </div>
  );
}
