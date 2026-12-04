import type { BillingSettings, Cents } from "@/lib/api/types";

/** `cents` x `bps` / 10000 rounded half up, the same rule the server uses. */
export function percentOfCents(cents: Cents, bps: number): Cents {
  return Math.floor((cents * bps * 2 + 10_000) / 20_000);
}

export type PenaltyRules = Pick<
  BillingSettings,
  "penaltyRateBps" | "penaltyGraceDays" | "penaltyCapPct"
>;

export interface PenaltyPreview {
  /** Days on which a penalty is charged (days late minus the grace period). */
  chargedDays: number;
  /** Penalty for the first charged day. */
  firstDayCents: Cents;
  totalCents: Cents;
  /** The cap stopped the penalty from growing further. */
  capped: boolean;
  /** Most the penalty can reach, null when there is no cap. */
  capCents: Cents | null;
}

/**
 * Worked example of the late penalty rules for an unpaid invoice that is `daysLate` days past its
 * due date. Mirrors the daily job: simple interest on the unpaid rent only (never on penalties),
 * stopping at the cap.
 */
export function previewPenalty(
  invoiceCents: Cents,
  daysLate: number,
  rules: PenaltyRules,
): PenaltyPreview {
  const chargedDays = Math.max(0, daysLate - rules.penaltyGraceDays);
  const capCents =
    rules.penaltyCapPct === null ? null : percentOfCents(invoiceCents, rules.penaltyCapPct * 100);
  let total = 0;
  let first = 0;
  let capped = false;
  for (let day = 1; day <= chargedDays; day++) {
    let amount = percentOfCents(invoiceCents, rules.penaltyRateBps);
    if (capCents !== null) {
      const room = capCents - total;
      if (amount >= room) capped = true;
      amount = Math.min(amount, room);
    }
    if (amount <= 0) break;
    if (day === 1) first = amount;
    total += amount;
  }
  return { chargedDays, firstDayCents: first, totalCents: total, capped, capCents };
}
