"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { format, parse } from "date-fns";
import type { MonthlyCollection, MonthlyIncomeExpense } from "@/lib/api/types";
import { formatMoney } from "@/lib/utils";

const monthLabel = (month: string) => format(parse(month, "yyyy-MM", new Date()), "MMM");
const thousands = (cents: number) => `${Math.round(cents / 100 / 1000)}k`;
const tooltipStyle = { borderRadius: 12, border: "1px solid var(--border)", fontSize: 12 };

interface SeriesBarChartProps {
  rows: Record<string, string | number>[];
  series: { key: string; color: string }[];
  label: string;
}

function SeriesBarChart({ rows, series, label }: SeriesBarChartProps) {
  return (
    <div className="h-48 w-full sm:h-64 lg:h-72" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={4}>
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
            width={48}
            stroke="var(--muted-foreground)"
            tickFormatter={thousands}
          />
          <Tooltip
            cursor={{ fill: "var(--muted)" }}
            formatter={(value) => formatMoney(Number(value))}
            contentStyle={tooltipStyle}
          />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[6, 6, 0, 0]} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Billed versus collected per month. Values are integer cents. */
export function CollectionsChart({ data }: { data: MonthlyCollection[] }) {
  return (
    <SeriesBarChart
      label="Bar chart of billed and collected rent per month"
      rows={data.map((d) => ({
        label: monthLabel(d.month),
        Billed: d.billedCents,
        Collected: d.collectedCents,
      }))}
      series={[
        { key: "Billed", color: "var(--chart-1)" },
        { key: "Collected", color: "var(--chart-2)" },
      ]}
    />
  );
}

/** Cash received versus expenses per month. Values are integer cents. */
export function IncomeExpenseChart({ data }: { data: MonthlyIncomeExpense[] }) {
  return (
    <SeriesBarChart
      label="Bar chart of income and expenses per month"
      rows={data.map((d) => ({
        label: monthLabel(d.month),
        Income: d.incomeCents,
        Expenses: d.expensesCents,
      }))}
      series={[
        { key: "Income", color: "var(--chart-2)" },
        { key: "Expenses", color: "var(--chart-3)" },
      ]}
    />
  );
}

export interface OccupancySlice {
  name: string;
  value: number;
  color: string;
}

/** Donut of unit states with the occupancy percentage in the centre. */
export function OccupancyDonut({ slices, pct }: { slices: OccupancySlice[]; pct: number }) {
  const visible = slices.filter((s) => s.value > 0);
  return (
    <div className="space-y-4">
      <div
        className="relative mx-auto h-48 w-48"
        role="img"
        aria-label={`${pct} percent of units occupied`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={visible}
              dataKey="value"
              nameKey="name"
              innerRadius={62}
              outerRadius={86}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              cornerRadius={8}
              paddingAngle={visible.length > 1 ? 2 : 0}
            >
              {visible.map((s) => (
                <Cell key={s.name} fill={s.color} />
              ))}
            </Pie>
            <Tooltip contentStyle={tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="tabular text-3xl font-bold text-navy-800">{pct}%</span>
          <span className="text-xs text-muted-foreground">occupied</span>
        </div>
      </div>
      <ul className="grid grid-cols-3 gap-2 text-center">
        {slices.map((s) => (
          <li key={s.name} className="rounded-xl bg-muted px-2 py-2">
            <p className="tabular text-lg font-bold text-navy-800">{s.value}</p>
            <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
              {s.name}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
