import type { Cents, Id, IsoDate, Penalty, PenaltyStatus } from "@/lib/api/types";

/** Still owed on one daily penalty. Waived penalties owe nothing. */
export function penaltyOutstanding(penalty: Penalty): Cents {
  return penalty.status === "WAIVED" ? 0 : Math.max(0, penalty.amountCents - penalty.paidCents);
}

/** The part of a waived penalty that was forgiven (what was unpaid when it was waived). */
export function penaltyWaived(penalty: Penalty): Cents {
  return penalty.status === "WAIVED" ? Math.max(0, penalty.amountCents - penalty.paidCents) : 0;
}

/** Only penalties that still owe money can be waived. */
export function canWaive(penalty: Penalty): boolean {
  return penalty.status === "ACCRUED" || penalty.status === "PARTLY_PAID";
}

export interface InvoicePenaltySummary {
  invoiceId: Id;
  invoiceNumber: string;
  leaseId: Id;
  tenantName: string;
  unitNo: string;
  /** Number of daily penalties charged on the invoice. */
  days: number;
  lastDate: IsoDate;
  /** Total charged across all days, including waived ones. */
  chargedCents: Cents;
  paidCents: Cents;
  waivedCents: Cents;
  outstandingCents: Cents;
  /** ACCRUED while money is owed, WAIVED when only waivers cleared it, otherwise PAID. */
  status: PenaltyStatus;
}

/** Groups daily penalties by invoice, newest activity first. */
export function summarizeByInvoice(penalties: readonly Penalty[]): InvoicePenaltySummary[] {
  const byInvoice = new Map<Id, InvoicePenaltySummary>();
  for (const p of penalties) {
    const current = byInvoice.get(p.invoiceId) ?? {
      invoiceId: p.invoiceId,
      invoiceNumber: p.invoiceNumber,
      leaseId: p.leaseId,
      tenantName: p.tenantName,
      unitNo: p.unitNo,
      days: 0,
      lastDate: p.date,
      chargedCents: 0,
      paidCents: 0,
      waivedCents: 0,
      outstandingCents: 0,
      status: "PAID" as PenaltyStatus,
    };
    current.days += 1;
    if (p.date > current.lastDate) current.lastDate = p.date;
    current.chargedCents += p.amountCents;
    current.paidCents += p.paidCents;
    current.waivedCents += penaltyWaived(p);
    current.outstandingCents += penaltyOutstanding(p);
    byInvoice.set(p.invoiceId, current);
  }
  for (const s of byInvoice.values()) {
    s.status =
      s.outstandingCents > 0
        ? "ACCRUED"
        : s.waivedCents > 0 && s.paidCents === 0
          ? "WAIVED"
          : "PAID";
  }
  return [...byInvoice.values()].sort((a, b) => b.lastDate.localeCompare(a.lastDate));
}
