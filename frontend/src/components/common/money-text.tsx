import { cn, formatMoney, type Cents } from "@/lib/utils";

export interface MoneyTextProps {
  /** Integer cents. */
  cents: Cents;
  className?: string;
  /** Colour negative amounts red. */
  highlightNegative?: boolean;
}

/** Renders an LKR amount as "Rs. 125,000.00" with tabular numerals. */
export function MoneyText({ cents, className, highlightNegative = false }: MoneyTextProps) {
  return (
    <span
      className={cn(
        "tabular whitespace-nowrap",
        highlightNegative && cents < 0 && "text-danger-strong",
        className,
      )}
    >
      {formatMoney(cents)}
    </span>
  );
}
