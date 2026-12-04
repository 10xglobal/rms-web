import type { Invoice, IsoDate, Lease } from "@/lib/api/types";

const LIVE_ORDER = ["ACTIVE", "MOVE_OUT", "EXPIRED"] as const;

/** The lease a tenant is living under: a live one first, otherwise the most recent. */
export function currentLease(leases: readonly Lease[]): Lease | null {
  for (const status of LIVE_ORDER) {
    const found = leases.find((l) => l.status === status);
    if (found) return found;
  }
  return [...leases].sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null;
}

const UNPAID = new Set(["SENT", "PARTLY_PAID", "OVERDUE"]);

/** Invoices that still need paying, soonest due date first. Drafts are not shown to tenants. */
export function unpaidInvoices(invoices: readonly Invoice[]): Invoice[] {
  return invoices
    .filter((i) => UNPAID.has(i.status) && i.balanceCents > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** The next date a payment is due: an overdue invoice counts, so this can be in the past. */
export function nextDueDate(invoices: readonly Invoice[]): IsoDate | null {
  return unpaidInvoices(invoices)[0]?.dueDate ?? null;
}

/** What the tenant should write on a bank transfer so the office can match it. */
export function paymentReference(unitNo: string, invoiceNumber?: string): string {
  return invoiceNumber ? `${unitNo} ${invoiceNumber}` : `RENT ${unitNo}`;
}

/**
 * Months from the start of the lease up to and including the current one, newest first, as
 * "yyyy-MM". Capped so a long lease does not produce an endless list.
 */
export function statementMonths(startDate: IsoDate, today: IsoDate, max = 24): string[] {
  const months: string[] = [];
  let [year, month] = today.slice(0, 7).split("-").map(Number) as [number, number];
  const first = startDate.slice(0, 7);
  while (months.length < max) {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    if (key < first) break;
    months.push(key);
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  return months;
}

/** First and last day of a "yyyy-MM" month. */
export function monthRange(month: string): { from: IsoDate; to: IsoDate } {
  const [year, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}
