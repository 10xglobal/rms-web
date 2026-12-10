import { DateTime } from 'luxon';

/**
 * Date helpers. Business dates are Colombo calendar dates held as "YYYY-MM-DD" strings and
 * computed with UTC arithmetic, so results never depend on the server timezone. Sri Lanka has a
 * fixed +05:30 offset and no daylight saving, but the IANA zone is used everywhere.
 */
export const APP_TIMEZONE = 'Asia/Colombo';

/** "2026-12-02" */
export type IsoDate = string;
/** "2026-12-02T09:05:00+05:30" */
export type IsoDateTime = string;
/** "2026-12" */
export type Month = string;

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function toUtc(date: IsoDate): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10);
}

/** True for a real calendar date in "YYYY-MM-DD" form (rejects 2026-02-30). */
export function isIsoDate(value: unknown): value is IsoDate {
  return typeof value === 'string' && ISO_DATE.test(value) && fromUtc(toUtc(value)) === value;
}

/** True for "YYYY-MM". */
export function isMonth(value: unknown): value is Month {
  return typeof value === 'string' && MONTH.test(value);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Adds calendar months, clamping the day (31 Jan + 1 month = 28 Feb, 29 Feb + 12 months = 28 Feb). */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const day = Math.min(d, daysInMonth(year, month));
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Whole days from `b` to `a` (a - b). */
export function diffDays(a: IsoDate, b: IsoDate): number {
  return Math.round((toUtc(a) - toUtc(b)) / DAY_MS);
}

export function monthOf(date: IsoDate): Month {
  return date.slice(0, 7);
}

export function firstOfMonth(month: Month): IsoDate {
  return `${month}-01`;
}

export function lastOfMonth(month: Month): IsoDate {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
}

export function addPeriods(month: Month, months: number): Month {
  return monthOf(addMonths(firstOfMonth(month), months));
}

export function dayOfMonth(date: IsoDate): number {
  return Number(date.slice(8, 10));
}

/** A "YYYY-MM-DD" string as the Date Prisma expects for a @db.Date column (UTC midnight). */
export function dbDate(date: IsoDate): Date {
  return new Date(toUtc(date));
}

/** A @db.Date column value back to "YYYY-MM-DD". Reads UTC parts, never local ones. */
export function isoDate(value: Date): IsoDate {
  return value.toISOString().slice(0, 10);
}

export function isoDateOrNull(value: Date | null | undefined): IsoDate | null {
  return value ? isoDate(value) : null;
}

/** A moment as ISO 8601 with the Colombo offset, for example "2026-12-02T09:05:00+05:30". */
export function isoDateTime(value: Date): IsoDateTime {
  return DateTime.fromJSDate(value, { zone: APP_TIMEZONE }).toFormat("yyyy-MM-dd'T'HH:mm:ssZZ");
}

export function isoDateTimeOrNull(value: Date | null | undefined): IsoDateTime | null {
  return value ? isoDateTime(value) : null;
}

/** The Colombo calendar date of a moment. */
export function colomboDateOf(value: Date): IsoDate {
  return DateTime.fromJSDate(value, { zone: APP_TIMEZONE }).toFormat('yyyy-MM-dd');
}

/** The moment a Colombo calendar date starts (00:00 +05:30). Use for inclusive range filters. */
export function startOfColomboDay(date: IsoDate): Date {
  return DateTime.fromISO(date, { zone: APP_TIMEZONE }).startOf('day').toJSDate();
}

/** A Colombo calendar date at a given time of day, as a moment. */
export function colomboAt(date: IsoDate, time = '09:00:00'): Date {
  return DateTime.fromISO(`${date}T${time}`, { zone: APP_TIMEZONE }).toJSDate();
}

/** Parses an ISO 8601 timestamp with an offset. Returns null when it is not one. */
export function parseIsoDateTime(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const parsed = DateTime.fromISO(value, { setZone: true });
  if (!parsed.isValid || !/[zZ]|[+-]\d{2}:?\d{2}$/.test(value)) return null;
  return parsed.toJSDate();
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-02" to "02 Dec 2026", the display format for documents and messages. */
export function formatDisplayDate(date: IsoDate): string {
  const [y, m, d] = date.split('-');
  return `${d} ${MONTH_NAMES[Number(m) - 1]} ${y}`;
}
