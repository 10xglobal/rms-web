"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** Recharts is large, so the chart bundle loads on demand and never during server rendering. */
const loading = () => <Skeleton className="h-48 w-full sm:h-64 lg:h-72" />;

export const CollectionsChart = dynamic(() => import("./charts").then((m) => m.CollectionsChart), {
  ssr: false,
  loading,
});
export const IncomeExpenseChart = dynamic(
  () => import("./charts").then((m) => m.IncomeExpenseChart),
  { ssr: false, loading },
);
export const OccupancyDonut = dynamic(() => import("./charts").then((m) => m.OccupancyDonut), {
  ssr: false,
  loading,
});
