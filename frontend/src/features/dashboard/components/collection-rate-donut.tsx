"use client";

import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";

/** Donut with the collection percentage in the centre. */
export function CollectionRateDonut({ pct }: { pct: number }) {
  const value = Math.min(100, Math.max(0, pct));
  const data = [
    { name: "Collected", value },
    { name: "Outstanding", value: 100 - value },
  ];

  return (
    <div
      className="relative mx-auto h-52 w-52"
      role="img"
      aria-label={`${value} percent of billed rent collected`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            innerRadius={66}
            outerRadius={90}
            startAngle={90}
            endAngle={-270}
            stroke="none"
            cornerRadius={8}
            paddingAngle={2}
          >
            <Cell fill="var(--success)" />
            <Cell fill="var(--navy-100)" />
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="tabular text-3xl font-bold text-navy-800">{value}%</span>
        <span className="text-xs text-muted-foreground">collected</span>
      </div>
    </div>
  );
}
