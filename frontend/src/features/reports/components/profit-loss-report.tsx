"use client";

import { useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, TrendingUp } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { FormField } from "@/components/common/form-field";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { NativeSelect } from "@/components/ui/native-select";
import { errorMessage, type ProfitLossMonth } from "@/lib/api";
import { nowInColombo } from "@/lib/utils";
import { IncomeExpenseChart } from "@/features/dashboard/components/lazy-charts";
import { useProfitLossReport } from "../hooks/use-reports";
import { REPORTS, monthLabel, reportYears, share } from "../lib/reports";
import { ShareBars } from "./lazy-report-charts";
import {
  ReportCard,
  ReportSkeleton,
  ReportTable,
  StatGrid,
  type ReportColumn,
} from "./report-parts";
import { ReportShell } from "./report-shell";

const DEFINITION = REPORTS[2];

const columns: ReportColumn<ProfitLossMonth>[] = [
  { key: "month", header: "Month", primary: true, cell: (m) => monthLabel(m.month) },
  {
    key: "income",
    header: "Income",
    align: "right",
    cell: (m) => <MoneyText cents={m.incomeCents} />,
  },
  {
    key: "expenses",
    header: "Expenses",
    align: "right",
    cell: (m) => <MoneyText cents={m.expensesCents} />,
  },
  {
    key: "net",
    header: "Net",
    align: "right",
    trailing: true,
    cell: (m) => <MoneyText cents={m.netCents} highlightNegative />,
  },
];

/** Income, expenses and net profit for each month of a year. */
export function ProfitLossReport() {
  const currentYear = nowInColombo().getFullYear();
  const [year, setYear] = useState(currentYear);
  const report = useProfitLossReport({ year });
  const data = report.data;

  return (
    <ReportShell
      report={DEFINITION}
      filterSummary={String(year)}
      exportQuery={{ year }}
      renderFilters={(p) => (
        <FormField label="Year" htmlFor={`${p}-year`}>
          <NativeSelect
            id={`${p}-year`}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {reportYears(currentYear).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      )}
    >
      {report.isLoading ? (
        <ReportSkeleton />
      ) : report.isError ? (
        <EmptyState title="Could not load the report" description={errorMessage(report.error)} />
      ) : data ? (
        <>
          <StatGrid>
            <KpiCard
              label="Income"
              value={<MoneyText cents={data.totalIncomeCents} />}
              icon={ArrowDownCircle}
              tone="green"
            />
            <KpiCard
              label="Expenses"
              value={<MoneyText cents={data.totalExpensesCents} />}
              icon={ArrowUpCircle}
              tone="orange"
            />
            <KpiCard
              label="Net profit"
              value={<MoneyText cents={data.netProfitCents} highlightNegative />}
              icon={TrendingUp}
              tone={data.netProfitCents >= 0 ? "purple" : "red"}
              className="sm:col-span-2"
            />
          </StatGrid>
          <ReportCard title={`Income and expenses, ${data.year}`}>
            <IncomeExpenseChart
              data={data.months.map((m) => ({
                month: m.month,
                incomeCents: m.incomeCents,
                expensesCents: m.expensesCents,
              }))}
            />
          </ReportCard>
          <div className="grid gap-4 lg:grid-cols-5">
            <ReportCard title="Month by month" className="lg:col-span-3">
              <ReportTable columns={columns} rows={data.months} rowKey={(m) => m.month} />
            </ReportCard>
            <ReportCard title="Where the money went" className="lg:col-span-2">
              {data.expensesByCategory.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No expenses recorded.
                </p>
              ) : (
                <ShareBars
                  rows={data.expensesByCategory.map((c) => ({
                    key: c.categoryId,
                    label: c.categoryName,
                    cents: c.amountCents,
                    pct: share(c.amountCents, data.totalExpensesCents),
                  }))}
                />
              )}
            </ReportCard>
          </div>
        </>
      ) : null}
    </ReportShell>
  );
}
