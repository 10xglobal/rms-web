"use client";

import { useMemo, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { FormField } from "@/components/common/form-field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { LedgerEntry } from "@/lib/api";
import { errorMessage } from "@/lib/api";
import { formatDate, toIsoDate } from "@/lib/utils";
import { useLeases } from "@/features/leases/hooks/use-leases";
import { useTenantStatement } from "../hooks/use-reports";
import { REPORTS } from "../lib/reports";
import {
  ReportCard,
  ReportSkeleton,
  ReportTable,
  StatGrid,
  type ReportColumn,
} from "./report-parts";
import { ReportShell } from "./report-shell";

const DEFINITION = REPORTS[0];

const columns: ReportColumn<LedgerEntry>[] = [
  {
    key: "date",
    header: "Date",
    primary: true,
    cell: (e) => <DateText value={e.createdAt} />,
  },
  { key: "description", header: "Description", cell: (e) => e.description },
  {
    key: "debit",
    header: "Charged",
    align: "right",
    cell: (e) => (e.debitCents > 0 ? <MoneyText cents={e.debitCents} /> : "-"),
  },
  {
    key: "credit",
    header: "Paid",
    align: "right",
    cell: (e) => (e.creditCents > 0 ? <MoneyText cents={e.creditCents} /> : "-"),
  },
  {
    key: "balance",
    header: "Balance",
    align: "right",
    trailing: true,
    cell: (e) => <MoneyText cents={e.balanceAfterCents} highlightNegative />,
  },
];

function monthsAgo(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return toIsoDate(d);
}

/** One lease's charges and payments over a period, with opening and closing balance. */
export function TenantStatementReport() {
  const leases = useLeases();
  const options = useMemo(
    () => (leases.data?.items ?? []).filter((l) => l.status !== "DRAFT"),
    [leases.data],
  );
  const [leaseId, setLeaseId] = useState("");
  const [from, setFrom] = useState(() => monthsAgo(3));
  const [to, setTo] = useState(() => toIsoDate(new Date()));
  const valid = leaseId !== "" && from !== "" && to !== "" && from <= to;
  const query = valid ? { leaseId, from, to } : null;
  const statement = useTenantStatement(query);
  const selected = options.find((l) => l.id === leaseId);

  return (
    <ReportShell
      report={DEFINITION}
      filterSummary={
        selected ? `${selected.unitNo}, ${formatDate(from)} to ${formatDate(to)}` : "Choose a lease"
      }
      exportQuery={query}
      renderFilters={(p) => (
        <>
          <FormField label="Lease" htmlFor={`${p}-lease`} className="md:col-span-3 lg:col-span-2">
            <NativeSelect
              id={`${p}-lease`}
              value={leaseId}
              onChange={(e) => setLeaseId(e.target.value)}
            >
              <option value="">Choose a lease</option>
              {options.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.unitNo}, {l.tenantName}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="From" htmlFor={`${p}-from`}>
            <Input
              id={`${p}-from`}
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </FormField>
          <FormField
            label="To"
            htmlFor={`${p}-to`}
            error={from > to ? "The end date is before the start date" : undefined}
          >
            <Input id={`${p}-to`} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </FormField>
        </>
      )}
    >
      {!valid ? (
        <EmptyState
          icon={FileSpreadsheet}
          tone="blue"
          title="Choose a lease"
          description="Pick a unit and a period to preview the statement, then export it."
        />
      ) : statement.isLoading ? (
        <ReportSkeleton />
      ) : statement.isError ? (
        <EmptyState
          title="Could not load the statement"
          description={errorMessage(statement.error)}
        />
      ) : statement.data ? (
        <>
          <StatGrid>
            <KpiCard
              label="Opening balance"
              value={<MoneyText cents={statement.data.openingBalanceCents} />}
              tone="slate"
            />
            <KpiCard
              label="Charged"
              value={<MoneyText cents={statement.data.totalChargesCents} />}
              tone="orange"
            />
            <KpiCard
              label="Paid"
              value={<MoneyText cents={statement.data.totalPaymentsCents} />}
              tone="green"
            />
            <KpiCard
              label="Closing balance"
              value={<MoneyText cents={statement.data.closingBalanceCents} />}
              tone="red"
            />
          </StatGrid>
          <ReportCard
            title={`${statement.data.lease.unitNo}, ${statement.data.tenant.fullName}`}
            description={`${formatDate(statement.data.from)} to ${formatDate(statement.data.to)}`}
          >
            <ReportTable
              columns={columns}
              rows={statement.data.entries}
              rowKey={(e) => e.id}
              empty="No charges or payments in this period."
            />
          </ReportCard>
        </>
      ) : null}
    </ReportShell>
  );
}
