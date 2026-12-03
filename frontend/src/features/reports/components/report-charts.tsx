"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { OccupancyTrendPoint } from "@/lib/api";
import { formatMoney } from "@/lib/utils";
import { shortMonth } from "../lib/reports";

const tooltipStyle = { borderRadius: 12, border: "1px solid var(--border)", fontSize: 12 };
const thousands = (cents: number) => `${Math.round(cents / 100 / 1000)}k`;

export interface BarDatum {
  label: string;
  cents: number;
  color?: string;
}

/** Compact vertical bars of money amounts, for example the aging buckets of the arrears. */
export function MoneyBars({ data, label }: { data: BarDatum[]; label: string }) {
  return (
    <div className="h-44 w-full sm:h-56" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            fontSize={12}
            stroke="var(--muted-foreground)"
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            fontSize={12}
            width={44}
            stroke="var(--muted-foreground)"
            tickFormatter={thousands}
          />
          <Tooltip
            cursor={{ fill: "var(--muted)" }}
            formatter={(value) => formatMoney(Number(value))}
            contentStyle={tooltipStyle}
          />
          <Bar dataKey="cents" radius={[6, 6, 0, 0]}>
            {data.map((d) => (
              <Cell key={d.label} fill={d.color ?? "var(--chart-1)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Occupancy percentage over the last 12 months. */
export function OccupancyTrendChart({ data }: { data: OccupancyTrendPoint[] }) {
  const rows = data.map((d) => ({ label: shortMonth(d.month), pct: d.occupancyPct }));
  return (
    <div
      className="h-44 w-full sm:h-56"
      role="img"
      aria-label="Area chart of occupancy percentage over 12 months"
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="occ-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-5)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--chart-5)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            fontSize={12}
            stroke="var(--muted-foreground)"
            interval="preserveStartEnd"
          />
          <YAxis
            domain={[0, 100]}
            tickLine={false}
            axisLine={false}
            fontSize={12}
            width={36}
            stroke="var(--muted-foreground)"
            tickFormatter={(v) => `${v}%`}
          />
          <Tooltip formatter={(value) => `${value}%`} contentStyle={tooltipStyle} />
          <Area
            type="monotone"
            dataKey="pct"
            name="Occupancy"
            stroke="var(--chart-5)"
            strokeWidth={2}
            fill="url(#occ-fill)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal share bars, used for expense categories. Pure markup so it stays crisp on phones. */
export function ShareBars({
  rows,
}: {
  rows: { key: string; label: string; cents: number; pct: number }[];
}) {
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 font-medium break-words">{row.label}</span>
            <span className="tabular shrink-0 text-xs text-muted-foreground">
              {row.pct}% ·{" "}
              <span className="font-semibold text-foreground">{formatMoney(row.cents)}</span>
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-amber-500"
              style={{ width: `${Math.max(row.pct, 2)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
