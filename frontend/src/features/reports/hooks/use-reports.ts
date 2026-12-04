import { useMutation, useQuery } from "@tanstack/react-query";
import {
  reportsApi,
  saveFile,
  type ExportFormat,
  type IncomeExpenseQuery,
  type ProfitLossQuery,
  type TenantStatementQuery,
} from "@/lib/api";

export function useTenantStatement(query: TenantStatementQuery | null) {
  return useQuery({
    queryKey: ["reports", "tenant-statement", query],
    queryFn: () => reportsApi.tenantStatement(query as TenantStatementQuery),
    enabled: !!query,
  });
}

export function useIncomeExpenseReport(query: IncomeExpenseQuery) {
  return useQuery({
    queryKey: ["reports", "income-expense", query],
    queryFn: () => reportsApi.incomeExpense(query),
  });
}

export function useProfitLossReport(query: ProfitLossQuery) {
  return useQuery({
    queryKey: ["reports", "profit-loss", query],
    queryFn: () => reportsApi.profitLoss(query),
  });
}

export function useOccupancyReport() {
  return useQuery({ queryKey: ["reports", "occupancy"], queryFn: () => reportsApi.occupancy() });
}

export function useArrearsReport() {
  return useQuery({ queryKey: ["reports", "arrears"], queryFn: () => reportsApi.arrears() });
}

/** Downloads a report as PDF or Excel and hands it to the browser. */
export function useExportReport() {
  return useMutation({
    mutationFn: async (input: {
      report: Parameters<typeof reportsApi.export>[0];
      format: Exclude<ExportFormat, "json">;
      query?: object;
    }) => saveFile(await reportsApi.export(input.report, input.format, input.query)),
  });
}
