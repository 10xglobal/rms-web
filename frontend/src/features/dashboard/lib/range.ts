import { format, subMonths } from "date-fns";
import { nowInColombo } from "@/lib/utils";

export const RANGE_PRESETS = [
  { id: "12m", label: "Last 12 months", months: 12 },
  { id: "6m", label: "Last 6 months", months: 6 },
  { id: "3m", label: "Last 3 months", months: 3 },
  { id: "ytd", label: "Year to date", months: null },
] as const;

export type RangeId = (typeof RANGE_PRESETS)[number]["id"];

export const DEFAULT_RANGE: RangeId = "12m";

export interface MonthRange {
  /** "YYYY-MM", inclusive. */
  from: string;
  to: string;
}

/** Resolves a preset to a month window ending in the current Asia/Colombo month. */
export function rangeFor(id: RangeId): MonthRange {
  const now = nowInColombo();
  const to = format(now, "yyyy-MM");
  const preset = RANGE_PRESETS.find((p) => p.id === id) ?? RANGE_PRESETS[0];
  if (preset.months === null) return { from: `${format(now, "yyyy")}-01`, to };
  return { from: format(subMonths(now, preset.months - 1), "yyyy-MM"), to };
}

export function rangeLabel(id: RangeId): string {
  return (RANGE_PRESETS.find((p) => p.id === id) ?? RANGE_PRESETS[0]).label.toLowerCase();
}
