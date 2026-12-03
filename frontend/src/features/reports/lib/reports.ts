import {
  BedDouble,
  CalendarRange,
  FileSpreadsheet,
  Scale,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { format, parse } from "date-fns";
import type { ExportFormat } from "@/lib/api";
import type { Tone } from "@/components/ui/tones";

export const REPORT_SLUGS = [
  "tenant-statement",
  "income-expense",
  "profit-loss",
  "outstanding",
  "occupancy",
] as const;
export type ReportSlug = (typeof REPORT_SLUGS)[number];

/** The API path segment each report is served from (and exported with). */
export const REPORT_API_NAME = {
  "tenant-statement": "tenant-statement",
  "income-expense": "income-expense",
  "profit-loss": "profit-loss",
  outstanding: "arrears",
  occupancy: "occupancy",
} as const satisfies Record<ReportSlug, string>;

export interface ReportDefinition {
  slug: ReportSlug;
  title: string;
  description: string;
  icon: LucideIcon;
  tone: Tone;
}

export const REPORTS: ReportDefinition[] = [
  {
    slug: "tenant-statement",
    title: "Tenant monthly statement",
    description: "Every charge and payment for one lease over a period.",
    icon: FileSpreadsheet,
    tone: "blue",
  },
  {
    slug: "income-expense",
    title: "Monthly income and expense",
    description: "Cash received against money spent in a month.",
    icon: Scale,
    tone: "green",
  },
  {
    slug: "profit-loss",
    title: "Annual profit and loss",
    description: "Income, expenses and net profit month by month.",
    icon: TrendingUp,
    tone: "purple",
  },
  {
    slug: "outstanding",
    title: "Outstanding balances",
    description: "Who owes what, grouped by how late it is.",
    icon: CalendarRange,
    tone: "red",
  },
  {
    slug: "occupancy",
    title: "Occupancy",
    description: "Let, vacant and under repair units, with the trend.",
    icon: BedDouble,
    tone: "teal",
  },
];

export function isReportSlug(value: string): value is ReportSlug {
  return (REPORT_SLUGS as readonly string[]).includes(value);
}

export const EXPORT_LABELS: Record<Exclude<ExportFormat, "json">, string> = {
  pdf: "PDF",
  xlsx: "Excel",
};

/** "2026-11" as "Nov 2026". */
export function monthLabel(month: string): string {
  return format(parse(month, "yyyy-MM", new Date()), "MMM yyyy");
}

/** "2026-11" as "Nov". */
export function shortMonth(month: string): string {
  return format(parse(month, "yyyy-MM", new Date()), "MMM");
}

/** The years offered by the annual report: this year and the three before it. */
export function reportYears(currentYear: number): number[] {
  return [0, 1, 2, 3].map((back) => currentYear - back);
}

/** Share of `part` in `whole` as a whole percent, 0 when there is nothing to share. */
export function share(part: number, whole: number): number {
  return whole <= 0 ? 0 : Math.round((part * 100) / whole);
}
