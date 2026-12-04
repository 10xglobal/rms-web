"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarRange, Users } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { FormField } from "@/components/common/form-field";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { NativeSelect } from "@/components/ui/native-select";
import { errorMessage, type ArrearsRow } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { useArrearsReport } from "../hooks/use-reports";
import { REPORTS } from "../lib/reports";
import { MoneyBars } from "./lazy-report-charts";
import {
  ReportCard,
  ReportSkeleton,
  ReportTable,
  StatGrid,
  type ReportColumn,
} from "./report-parts";
import { ReportShell } from "./report-shell";

const DEFINITION = REPORTS[3];

const BUCKETS = {
  all: { label: "Everyone who owes", pick: () => true },
  current: { label: "Not yet due", pick: (r: ArrearsRow) => r.currentCents > 0 },
  d30: { label: "1 to 30 days late", pick: (r: ArrearsRow) => r.days1to30Cents > 0 },
  d60: { label: "31 to 60 days late", pick: (r: ArrearsRow) => r.days31to60Cents > 0 },
  d61: { label: "Over 60 days late", pick: (r: ArrearsRow) => r.days61PlusCents > 0 },
} as const;
type BucketKey = keyof typeof BUCKETS;

const money = (cents: number) => (cents > 0 ? <MoneyText cents={cents} /> : "-");

const columns: ReportColumn<ArrearsRow>[] = [
  {
    key: "tenant",
    header: "Tenant",
    primary: true,
    cell: (r) => (
      <Link href={`/leases/${r.leaseId}`} className="hover:underline">
        {r.unitNo}, {r.tenantName}
      </Link>
    ),
  },
  { key: "current", header: "Not yet due", align: "right", cell: (r) => money(r.currentCents) },
  { key: "d30", header: "1 to 30", align: "right", cell: (r) => money(r.days1to30Cents) },
  { key: "d60", header: "31 to 60", align: "right", cell: (r) => money(r.days31to60Cents) },
  { key: "d61", header: "Over 60", align: "right", cell: (r) => money(r.days61PlusCents) },
  { key: "pen", header: "Penalties", align: "right", cell: (r) => money(r.penaltiesCents) },
  {
    key: "total",
    header: "Total",
    align: "right",
    trailing: true,
    cell: (r) => <MoneyText cents={r.totalCents} className="font-semibold" />,
  },
];

/** Balances owed, split by how long they have been overdue. */
export function ArrearsReport() {
  const [bucket, setBucket] = useState<BucketKey>("all");
  const report = useArrearsReport();
  const data = report.data;
  const rows = data ? data.rows.filter(BUCKETS[bucket].pick) : [];
  const sum = (pick: (r: ArrearsRow) => number) =>
    data ? data.rows.reduce((s, r) => s + pick(r), 0) : 0;
  const overdue = sum((r) => r.days1to30Cents + r.days31to60Cents + r.days61PlusCents);

  return (
    <ReportShell
      report={DEFINITION}
      filterSummary={BUCKETS[bucket].label}
      exportQuery={{}}
      renderFilters={(p) => (
        <FormField
          label="Show"
          htmlFor={`${p}-bucket`}
          hint="Exports always include everyone."
          className="md:col-span-2"
        >
          <NativeSelect
            id={`${p}-bucket`}
            value={bucket}
            onChange={(e) => setBucket(e.target.value as BucketKey)}
          >
            {(Object.keys(BUCKETS) as BucketKey[]).map((key) => (
              <option key={key} value={key}>
                {BUCKETS[key].label}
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
              label="Total outstanding"
              value={<MoneyText cents={data.totalCents} />}
              icon={CalendarRange}
              tone="red"
              className="sm:col-span-2 lg:col-span-1"
            />
            <KpiCard
              label="Overdue rent"
              value={<MoneyText cents={overdue} />}
              icon={AlertTriangle}
              tone="orange"
            />
            <KpiCard
              label="Tenants owing"
              value={String(data.rows.length)}
              icon={Users}
              tone="purple"
            />
            <KpiCard label="As of" value={formatDate(data.asOf)} tone="slate" />
          </StatGrid>
          <ReportCard
            title="How late the money is"
            description="Rent by days overdue, plus penalties"
          >
            <MoneyBars
              label="Bar chart of outstanding balances by days overdue"
              data={[
                { label: "Not due", cents: sum((r) => r.currentCents), color: "var(--chart-1)" },
                { label: "1-30", cents: sum((r) => r.days1to30Cents), color: "var(--chart-3)" },
                { label: "31-60", cents: sum((r) => r.days31to60Cents), color: "var(--warning)" },
                { label: "60+", cents: sum((r) => r.days61PlusCents), color: "var(--danger)" },
                {
                  label: "Penalties",
                  cents: sum((r) => r.penaltiesCents),
                  color: "var(--chart-4)",
                },
              ]}
            />
          </ReportCard>
          <ReportCard title="Tenants" description={`${rows.length} of ${data.rows.length} shown`}>
            <ReportTable
              columns={columns}
              rows={rows}
              rowKey={(r) => r.leaseId}
              empty="Nobody owes money in this group."
            />
          </ReportCard>
        </>
      ) : null}
    </ReportShell>
  );
}
