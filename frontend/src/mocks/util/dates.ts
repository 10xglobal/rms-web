import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { APP_TIMEZONE } from "@/lib/utils";
import type { IsoDate, IsoDateTime } from "@/lib/api/types";

/**
 * Calendar date helpers working on "YYYY-MM-DD" strings with UTC arithmetic, so results
 * never depend on the browser timezone. Sri Lanka has a fixed +05:30 offset, no DST.
 */
const DAY_MS = 86_400_000;

function toUtc(date: IsoDate): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Adds calendar months, clamping the day (31 Jan + 1 month = 28 Feb). */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const [y, m, d] = date.split("-").map(Number);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const day = Math.min(d, daysInMonth(year, month));
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Whole days from `b` to `a` (a - b). */
export function diffDays(a: IsoDate, b: IsoDate): number {
  return Math.round((toUtc(a) - toUtc(b)) / DAY_MS);
}

/** "2026-12" */
export function monthOf(date: IsoDate): string {
  return date.slice(0, 7);
}

export function firstOfMonth(period: string): IsoDate {
  return `${period}-01`;
}

export function lastOfMonth(period: string): IsoDate {
  const [y, m] = period.split("-").map(Number);
  return `${period}-${String(daysInMonth(y, m)).padStart(2, "0")}`;
}

export function addPeriods(period: string, months: number): string {
  return monthOf(addMonths(firstOfMonth(period), months));
}

export function dayOfMonth(date: IsoDate): number {
  return Number(date.slice(8, 10));
}

/** Combines a calendar date with a time of day in Asia/Colombo. */
export function isoAt(date: IsoDate, time = "09:00:00"): IsoDateTime {
  return `${date}T${time}+05:30`;
}

export function todayColombo(): IsoDate {
  return format(TZDate.tz(APP_TIMEZONE), "yyyy-MM-dd");
}

export function nowColombo(): IsoDateTime {
  return format(TZDate.tz(APP_TIMEZONE), "yyyy-MM-dd'T'HH:mm:ssxxx");
}

/** The calendar date part of a timestamp. */
export function dateOf(timestamp: IsoDateTime): IsoDate {
  return timestamp.slice(0, 10);
}
