"use client";

import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { MoneyText } from "@/components/common/money-text";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ALL_ROWS, type Id, type Penalty } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { usePenalties } from "../hooks/use-penalties";
import { canWaive, summarizeByInvoice } from "../lib/summary";
import { WaivePenaltyDialog } from "./waive-penalty-dialog";

/** Daily penalty accrual history of one invoice, oldest day first. Super Admin can waive. */
export function PenaltyAccrualList({ invoiceId }: { invoiceId: Id }) {
  const { user } = useAuth();
  const { data, isLoading } = usePenalties({ ...ALL_ROWS, invoiceId, sort: "date" });
  const [waiving, setWaiving] = useState<Penalty | null>(null);
  const penalties = data?.items ?? [];
  const summary = summarizeByInvoice(penalties)[0];
  const isSuperAdmin = user?.role === "SUPER_ADMIN";

  if (isLoading) {
    return (
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded-xl" />
        ))}
      </div>
    );
  }
  if (penalties.length === 0) {
    return (
      <EmptyState
        icon={ShieldAlert}
        tone="green"
        title="No penalties"
        description="No late penalties have been charged on this invoice."
        className="py-6"
      />
    );
  }

  return (
    <div>
      {summary && (
        <dl className="mb-3 grid grid-cols-3 gap-2 rounded-xl bg-muted p-3 text-center text-xs">
          <div>
            <dt className="text-muted-foreground">Charged</dt>
            <dd className="mt-0.5 text-sm font-semibold">
              <MoneyText cents={summary.chargedCents} />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Paid or waived</dt>
            <dd className="mt-0.5 text-sm font-semibold">
              <MoneyText cents={summary.paidCents + summary.waivedCents} />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Outstanding</dt>
            <dd className="mt-0.5 text-sm font-semibold text-danger-strong">
              <MoneyText cents={summary.outstandingCents} />
            </dd>
          </div>
        </dl>
      )}
      <ol className="divide-y rounded-xl border">
        {penalties.map((p) => (
          <li key={p.id} className="flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                <DateText value={p.date} />
              </p>
              <p className="text-xs text-muted-foreground">
                {(p.rateBps / 100).toFixed(2)}% of <MoneyText cents={p.overdueBaseCents} />
              </p>
              {p.status === "WAIVED" && p.waiveReason && (
                <p className="mt-0.5 text-xs text-muted-foreground">Waived: {p.waiveReason}</p>
              )}
            </div>
            <div className="text-right">
              <MoneyText cents={p.amountCents} className="text-sm font-semibold" />
              <div className="mt-1">
                <StatusBadge status={p.status} />
              </div>
            </div>
            {isSuperAdmin && canWaive(p) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setWaiving(p)}
                aria-label={`Waive the penalty charged on ${p.date}`}
              >
                Waive
              </Button>
            )}
          </li>
        ))}
      </ol>
      <WaivePenaltyDialog penalty={waiving} onClose={() => setWaiving(null)} />
    </div>
  );
}
