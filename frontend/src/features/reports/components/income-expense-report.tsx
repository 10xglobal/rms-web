"use client";

import { useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, Scale } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { FormField } from "@/components/common/form-field";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/api";
import { toIsoDate } from "@/lib/utils";
import { useIncomeExpenseReport } from "../hooks/use-reports";
import { REPORTS, monthLabel, share } from "../lib/reports";
import { ShareBars } from "./lazy-report-charts";
import { ReportCard, ReportSkeleton, ReportTable, StatGrid } from "./report-parts";
import { ReportShell } from "./report-shell";

const DEFINITION = REPORTS[1];

/** Cash received against money spent in one month. */
export function IncomeExpenseReport() {
  const [month, setMonth] = useState(() => toIsoDate(new Date()).slice(0, 7));
  const valid = /^\d{4}-\d{2}$/.test(month);
  const query = valid ? { month } : null;
  const report = useIncomeExpenseReport({ month });
  const data = valid ? report.data : undefined;

  const incomeRows = data
    ? [
        { key: "rent", label: "Rent", cents: data.income.rentCents },
        { key: "maintenance", label: "Maintenance charges", cents: data.income.maintenanceCents },
        { key: "penalties", label: "Late penalties", cents: data.income.penaltiesCents },
      ]
    : [];

  return (
    <ReportShell
      report={DEFINITION}
      filterSummary={valid ? monthLabel(month) : "Choose a month"}
      exportQuery={query}
      renderFilters={(p) => (
        <FormField label="Month" htmlFor={`${p}-month`}>
          <Input
            id={`${p}-month`}
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </FormField>
      )}
    >
      {!valid ? (
        <EmptyState icon={Scale} tone="green" title="Choose a month" />
      ) : report.isLoading ? (
        <ReportSkeleton />
      ) : report.isError ? (
        <EmptyState title="Could not load the report" description={errorMessage(report.error)} />
      ) : data ? (
        <>
          <StatGrid>
            <KpiCard
              label="Income"
              value={<MoneyText cents={data.income.totalCents} />}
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
              label="Net"
              value={<MoneyText cents={data.netCents} highlightNegative />}
              icon={Scale}
              tone={data.netCents >= 0 ? "blue" : "red"}
              className="sm:col-span-2 lg:col-span-1"
            />
          </StatGrid>
          <div className="grid gap-4 lg:grid-cols-2">
            <ReportCard title="Income" description={`Cash received in ${monthLabel(month)}`}>
              <ReportTable
                columns={[
                  { key: "label", header: "Source", primary: true, cell: (r) => r.label },
                  {
                    key: "cents",
                    header: "Amount",
                    align: "right",
                    trailing: true,
                    cell: (r) => <MoneyText cents={r.cents} />,
                  },
                ]}
                rows={incomeRows}
                rowKey={(r) => r.key}
              />
            </ReportCard>
            <ReportCard title="Expenses by category" description="Share of the month's spending">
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
