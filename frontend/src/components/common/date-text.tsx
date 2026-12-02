import { cn, formatDate, formatDateTime, toIsoDate, type DateInput } from "@/lib/utils";

export interface DateTextProps {
  value: DateInput;
  withTime?: boolean;
  className?: string;
}

/** Renders a date as "02 Dec 2026" in Asia/Colombo. */
export function DateText({ value, withTime = false, className }: DateTextProps) {
  return (
    <time dateTime={toIsoDate(value)} className={cn("tabular whitespace-nowrap", className)}>
      {withTime ? formatDateTime(value) : formatDate(value)}
    </time>
  );
}
