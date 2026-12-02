"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { format, parse } from "date-fns";
import type { MonthlyCollection } from "@/lib/api/types";
import { formatMoney } from "@/lib/utils";

/** Billed versus collected per month. Values are integer cents, shown as LKR. */
export function CollectionsChart({ data }: { data: MonthlyCollection[] }) {
  const rows = data.map((d) => ({
    label: format(parse(d.month, "yyyy-MM", new Date()), "MMM"),
    Billed: d.billedCents,
    Collected: d.collectedCents,
  }));

  return (
    <div
      className="h-72 w-full"
      role="img"
      aria-label="Bar chart of billed and collected rent per month"
    >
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
            tickFormatter={(cents: number) => `${Math.round(cents / 100 / 1000)}k`}
          />
          <Tooltip
            cursor={{ fill: "var(--muted)" }}
            formatter={(value) => formatMoney(Number(value))}
            contentStyle={{ borderRadius: 12, border: "1px solid var(--border)", fontSize: 12 }}
          />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Billed" fill="var(--chart-1)" radius={[6, 6, 0, 0]} />
          <Bar dataKey="Collected" fill="var(--chart-2)" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
