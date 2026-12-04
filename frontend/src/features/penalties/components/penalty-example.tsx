"use client";

import { MoneyText } from "@/components/common/money-text";
import { SectionCard } from "@/components/common/section-card";
import { useBillingSettings } from "@/features/settings/hooks/use-settings";
import { useAuth } from "@/lib/auth";
import { bpsToPercent } from "@/features/settings/lib/rates";
import { previewPenalty, type PenaltyRules } from "../lib/preview";

const EXAMPLE_INVOICE_CENTS = 10_000_000;
const EXAMPLE_DAYS = [5, 15, 30];

/** Worked example: what an unpaid Rs. 100,000.00 invoice would cost in penalties. */
export function PenaltyExample({ rules }: { rules: PenaltyRules }) {
  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">
        Example: a rent invoice of <MoneyText cents={EXAMPLE_INVOICE_CENTS} /> left unpaid.
      </p>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {EXAMPLE_DAYS.map((days) => {
          const result = previewPenalty(EXAMPLE_INVOICE_CENTS, days, rules);
          return (
            <div key={days} className="rounded-xl border bg-card px-2 py-3">
              <dt className="text-[11px] text-muted-foreground">{days} days late</dt>
              <dd className="mt-1 text-sm font-bold">
                <MoneyText cents={result.totalCents} />
              </dd>
              {result.capped && <p className="text-[10px] text-warning-strong">Cap reached</p>}
            </div>
          );
        })}
      </dl>
    </div>
  );
}

/** The current rules and an example, shown on the Penalties page. Staff only. */
export function PenaltyRulesCard() {
  const { user } = useAuth();
  const staff = user !== null && user.role !== "TENANT" && user.role !== "MAINTENANCE";
  const { data } = useBillingSettings(staff);
  if (!staff || !data) return null;
  return (
    <SectionCard title="Penalty rules" className="mb-4">
      <p className="mb-3 text-sm text-muted-foreground">
        {bpsToPercent(data.penaltyRateBps)}% per day after {data.penaltyGraceDays} grace day
        {data.penaltyGraceDays === 1 ? "" : "s"}
        {data.penaltyCapPct === null
          ? ", with no cap"
          : `, capped at ${data.penaltyCapPct}% of the invoice`}
        {data.penaltyCompounding ? ", compounding." : "."}
      </p>
      <PenaltyExample rules={data} />
    </SectionCard>
  );
}
