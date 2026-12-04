"use client";

import { useState } from "react";
import { BedDouble, DoorOpen, Percent, Wallet } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { FormField } from "@/components/common/form-field";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { StatusBadge } from "@/components/common/status-badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { errorMessage, type OccupancyVacantUnit } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { useOccupancyReport } from "../hooks/use-reports";
import { REPORTS } from "../lib/reports";
import { OccupancyTrendChart } from "./lazy-report-charts";
import {
  ReportCard,
  ReportSkeleton,
  ReportTable,
  StatGrid,
  type ReportColumn,
} from "./report-parts";
import { ReportShell } from "./report-shell";

const DEFINITION = REPORTS[4];

const TYPE_LABELS: Record<string, string> = {
  STUDIO: "Studio",
  ONE_BED: "1 bedroom",
  TWO_BED: "2 bedrooms",
  THREE_BED: "3 bedrooms",
};

const columns: ReportColumn<OccupancyVacantUnit>[] = [
  { key: "unit", header: "Unit", primary: true, cell: (u) => u.unitNo },
  { key: "type", header: "Type", cell: (u) => TYPE_LABELS[u.type] ?? u.type },
  { key: "floor", header: "Floor", cell: (u) => u.floor },
  {
    key: "status",
    header: "Status",
    trailing: true,
    cell: (u) => <StatusBadge status={u.status} />,
  },
  {
    key: "rent",
    header: "Advertised rent",
    align: "right",
    cell: (u) => <MoneyText cents={u.baseRentCents} />,
  },
];

/** Let, vacant and under repair units now, by block, and the occupancy trend. */
export function OccupancyReport() {
  const [block, setBlock] = useState("");
  const report = useOccupancyReport();
  const data = report.data;
  const vacant = data ? data.vacant.filter((u) => !block || u.unitNo.startsWith(`${block}-`)) : [];

  return (
    <ReportShell
      report={DEFINITION}
      filterSummary={block ? `Block ${block}` : "All blocks"}
      exportQuery={{}}
      renderFilters={(p) => (
        <FormField
          label="Block"
          htmlFor={`${p}-block`}
          hint="Narrows the unit list. Exports cover every block."
          className="md:col-span-2"
        >
          <NativeSelect id={`${p}-block`} value={block} onChange={(e) => setBlock(e.target.value)}>
            <option value="">All blocks</option>
            {data?.byBlock.map((b) => (
              <option key={b.block} value={b.block}>
                Block {b.block}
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
            <KpiCard label="Occupancy" value={`${data.occupancyPct}%`} icon={Percent} tone="teal" />
            <KpiCard
              label="Occupied"
              value={`${data.occupiedUnits} of ${data.totalUnits}`}
              icon={BedDouble}
              tone="blue"
            />
            <KpiCard
              label="Vacant or in repair"
              value={`${data.vacantUnits} + ${data.maintenanceUnits}`}
              icon={DoorOpen}
              tone="orange"
            />
            <KpiCard
              label="Rent not earned"
              value={<MoneyText cents={data.potentialRentLostCents} />}
              hint="per month"
              icon={Wallet}
              tone="red"
            />
          </StatGrid>
          <div className="grid gap-4 lg:grid-cols-2">
            <ReportCard title="Trend" description={`Last 12 months to ${formatDate(data.asOf)}`}>
              <OccupancyTrendChart data={data.trend} />
            </ReportCard>
            <ReportCard title="By block">
              <ul className="space-y-4">
                {data.byBlock.map((b) => (
                  <li key={b.block}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="font-semibold">Block {b.block}</span>
                      <span className="tabular text-xs text-muted-foreground">
                        {b.occupiedUnits} of {b.totalUnits} let, {b.vacantUnits} vacant,{" "}
                        {b.maintenanceUnits} in repair
                      </span>
                    </div>
                    <Progress
                      value={b.occupancyPct}
                      className="mt-1.5"
                      aria-label={`Block ${b.block} occupancy`}
                    />
                    <p className="mt-1 text-right text-xs font-semibold">{b.occupancyPct}%</p>
                  </li>
                ))}
              </ul>
            </ReportCard>
          </div>
          <ReportCard title="Units not let" description={`${vacant.length} units`}>
            <ReportTable
              columns={columns}
              rows={vacant}
              rowKey={(u) => u.unitId}
              empty="Every unit is let."
            />
          </ReportCard>
        </>
      ) : null}
    </ReportShell>
  );
}
