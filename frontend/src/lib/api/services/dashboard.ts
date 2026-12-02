import { client } from "../client";
import type { DashboardQuery, DashboardSummary } from "../types";

export const dashboardApi = {
  summary: (query?: DashboardQuery) => client.get<DashboardSummary>("/dashboard/summary", query),
};
