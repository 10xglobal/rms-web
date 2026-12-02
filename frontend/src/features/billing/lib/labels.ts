import type { InvoiceType, PaymentMethod } from "@/lib/api/types";

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
  CARD: "Card",
  DEPOSIT_ADJUSTMENT: "Deposit adjustment",
};

/** Methods staff can record by hand. Card and deposit adjustments come from other flows. */
export const RECORDABLE_METHODS = [
  "CASH",
  "BANK_TRANSFER",
  "CHEQUE",
] as const satisfies readonly PaymentMethod[];

/** Methods that need a reference (transfer slip or cheque number). */
export const REFERENCE_REQUIRED: readonly PaymentMethod[] = ["BANK_TRANSFER", "CHEQUE"];

export const INVOICE_TYPE_LABELS: Record<InvoiceType, string> = {
  RENT: "Rent",
  MAINTENANCE: "Maintenance",
  PENALTY: "Penalty",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12" as "Dec 2026". */
export function formatPeriod(period: string | null): string {
  if (!period) return "-";
  const [year, month] = period.split("-").map(Number);
  return `${MONTHS[(month ?? 1) - 1] ?? ""} ${year}`;
}
