import { client, type DownloadedFile } from "../client";
import type {
  ArrearsReport,
  ExportFormat,
  IncomeExpenseQuery,
  IncomeExpenseReport,
  OccupancyReport,
  ProfitLossQuery,
  ProfitLossReport,
  TenantStatementQuery,
  TenantStatementReport,
} from "../types";

export const reportsApi = {
  tenantStatement: (query: TenantStatementQuery) =>
    client.get<TenantStatementReport>("/reports/tenant-statement", query),
  incomeExpense: (query: IncomeExpenseQuery) =>
    client.get<IncomeExpenseReport>("/reports/income-expense", query),
  profitLoss: (query: ProfitLossQuery) =>
    client.get<ProfitLossReport>("/reports/profit-loss", query),
  arrears: () => client.get<ArrearsReport>("/reports/arrears"),
  occupancy: () => client.get<OccupancyReport>("/reports/occupancy"),
  export: (
    report: "tenant-statement" | "income-expense" | "profit-loss" | "arrears" | "occupancy",
    format: Exclude<ExportFormat, "json">,
    query?: object,
  ): Promise<DownloadedFile> => client.download(`/reports/${report}`, { ...query, format }),
};
