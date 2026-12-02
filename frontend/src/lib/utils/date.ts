import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

/** All dates in the product are shown in the complex's timezone. */
export const APP_TIMEZONE = "Asia/Colombo";

export type DateInput = Date | string | number;

export function toColomboDate(input: DateInput): TZDate {
  if (typeof input === "string") return new TZDate(input, APP_TIMEZONE);
  if (typeof input === "number") return new TZDate(input, APP_TIMEZONE);
  return new TZDate(input.getTime(), APP_TIMEZONE);
}

export function nowInColombo(): TZDate {
  return TZDate.tz(APP_TIMEZONE);
}

/** "02 Dec 2026" */
export function formatDate(input: DateInput): string {
  return format(toColomboDate(input), "dd MMM yyyy");
}

/** "02 Dec 2026, 14:30" */
export function formatDateTime(input: DateInput): string {
  return format(toColomboDate(input), "dd MMM yyyy, HH:mm");
}

/** "2026-12-02", for API payloads and date inputs. */
export function toIsoDate(input: DateInput): string {
  return format(toColomboDate(input), "yyyy-MM-dd");
}
