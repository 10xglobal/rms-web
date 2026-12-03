import type { Cents, Expense, ExpenseCategory, Id, IsoDate } from "@/lib/api/types";

/** "2026-12" for a date such as "2026-12-02". */
export function monthOf(date: IsoDate): string {
  return date.slice(0, 7);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec 2026" for "2026-12". */
export function monthLabel(month: string): string {
  const [year, number] = month.split("-");
  return `${MONTHS[Number(number) - 1] ?? number} ${year}`;
}

/** The month before a "YYYY-MM" month. */
export function previousMonth(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, "0")}`;
}

export function totalCents(expenses: Pick<Expense, "amountCents">[]): Cents {
  return expenses.reduce((sum, e) => sum + e.amountCents, 0);
}

/** Months that have at least one expense, newest first. */
export function monthsWithExpenses(expenses: Pick<Expense, "date">[]): string[] {
  return [...new Set(expenses.map((e) => monthOf(e.date)))].sort().reverse();
}

export function inMonth<T extends Pick<Expense, "date">>(expenses: T[], month: string): T[] {
  return expenses.filter((e) => monthOf(e.date) === month);
}

export interface CategoryTotal {
  categoryId: Id;
  name: string;
  totalCents: Cents;
  count: number;
  /** Share of the grand total, 0 to 100, one decimal. */
  percent: number;
}

/** Totals per category, biggest first. */
export function totalsByCategory(
  expenses: Pick<Expense, "categoryId" | "categoryName" | "amountCents">[],
): CategoryTotal[] {
  const grand = totalCents(expenses);
  const map = new Map<Id, CategoryTotal>();
  for (const e of expenses) {
    const row = map.get(e.categoryId) ?? {
      categoryId: e.categoryId,
      name: e.categoryName,
      totalCents: 0,
      count: 0,
      percent: 0,
    };
    row.totalCents += e.amountCents;
    row.count += 1;
    map.set(e.categoryId, row);
  }
  return [...map.values()]
    .map((row) => ({
      ...row,
      percent: grand > 0 ? Math.round((row.totalCents / grand) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name));
}

/** Change against the previous month in percent, or undefined when there is nothing to compare. */
export function monthDelta(current: Cents, previous: Cents): number | undefined {
  if (previous <= 0) return undefined;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/**
 * What the recurring expenses cost per month. A series is every expense of one category and
 * vendor. It is active while its latest expense is recurring, and then costs that amount once.
 * Mirrors the rule the backend uses to re-post them on the 1st of the month.
 */
export function recurringMonthlyCents(expenses: Expense[]): Cents {
  const latest = new Map<string, Expense>();
  for (const e of expenses) {
    const key = `${e.categoryId}|${e.vendor.toLowerCase()}`;
    const seen = latest.get(key);
    if (!seen || e.date > seen.date) latest.set(key, e);
  }
  return totalCents([...latest.values()].filter((e) => e.recurring));
}

export interface CategoryUsage {
  count: number;
  totalCents: Cents;
}

export function usageByCategory(
  categories: ExpenseCategory[],
  expenses: Pick<Expense, "categoryId" | "amountCents">[],
): Map<Id, CategoryUsage> {
  const usage = new Map<Id, CategoryUsage>(
    categories.map((c) => [c.id, { count: 0, totalCents: 0 }]),
  );
  for (const e of expenses) {
    const row = usage.get(e.categoryId);
    if (row) {
      row.count += 1;
      row.totalCents += e.amountCents;
    }
  }
  return usage;
}
