"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** Report charts load on demand so recharts stays out of the first bundle. */
const loading = () => <Skeleton className="h-48 w-full sm:h-64" />;

export const MoneyBars = dynamic(() => import("./report-charts").then((m) => m.MoneyBars), {
  ssr: false,
  loading,
});
export const OccupancyTrendChart = dynamic(
  () => import("./report-charts").then((m) => m.OccupancyTrendChart),
  { ssr: false, loading },
);
export const ShareBars = dynamic(() => import("./report-charts").then((m) => m.ShareBars), {
  ssr: false,
  loading,
});
