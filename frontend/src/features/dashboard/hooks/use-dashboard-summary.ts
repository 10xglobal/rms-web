import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { dashboardApi } from "@/lib/api";
import type { MonthRange } from "../lib/range";

export function useDashboardSummary(range: MonthRange) {
  return useQuery({
    queryKey: ["dashboard", "summary", range.from, range.to],
    queryFn: () => dashboardApi.summary(range),
    // Keep the old figures on screen while a new range loads.
    placeholderData: keepPreviousData,
  });
}
