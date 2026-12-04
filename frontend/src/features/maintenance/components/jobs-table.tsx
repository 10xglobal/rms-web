"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type DataTableFilter } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { MoneyText } from "@/components/common/money-text";
import { StatusBadge } from "@/components/common/status-badge";
import type { MaintenanceJob } from "@/lib/api";
import { JOB_STEPS, PRIORITY_LABELS, pipelineKey } from "../lib/jobs";
import { JobStatusBadge } from "./job-card";

const columns: ColumnDef<MaintenanceJob, unknown>[] = [
  {
    accessorKey: "number",
    header: "Job",
    enableHiding: false,
    cell: ({ row }) => (
      <span className="font-semibold whitespace-nowrap">{row.original.number}</span>
    ),
  },
  {
    accessorKey: "title",
    header: "Title",
    meta: { card: "subtitle" },
    cell: ({ row }) => <span className="font-medium">{row.original.title}</span>,
  },
  { accessorKey: "unitNo", header: "Unit" },
  {
    accessorKey: "assignedToName",
    header: "Assigned to",
    cell: ({ row }) => row.original.assignedToName ?? "Unassigned",
  },
  {
    accessorKey: "priority",
    header: "Priority",
    cell: ({ row }) => <StatusBadge status={row.original.priority} />,
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (job) => pipelineKey(job) ?? "CANCELLED",
    cell: ({ row }) => <JobStatusBadge job={row.original} />,
  },
  {
    accessorKey: "totalCostCents",
    header: "Cost",
    cell: ({ row }) => <MoneyText cents={row.original.totalCostCents} />,
  },
  {
    accessorKey: "reportedAt",
    header: "Reported",
    cell: ({ row }) => <DateText value={row.original.reportedAt} />,
  },
];

/** Table view of every job. Below md the DataTable turns each row into a card. */
export function JobsTable({
  jobs,
  isLoading,
  isError = false,
  onRetry,
}: {
  jobs: MaintenanceJob[];
  isLoading: boolean;
  isError?: boolean;
  onRetry?: () => void;
}) {
  const router = useRouter();
  const filters = useMemo<DataTableFilter[]>(
    () => [
      {
        columnId: "status",
        label: "Status",
        options: [
          ...JOB_STEPS.map((s) => ({ label: s.label, value: s.key })),
          { label: "Cancelled", value: "CANCELLED" },
        ],
      },
      {
        columnId: "priority",
        label: "Priority",
        options: Object.entries(PRIORITY_LABELS).map(([value, label]) => ({ label, value })),
      },
    ],
    [],
  );
  return (
    <DataTable
      columns={columns}
      data={jobs}
      isLoading={isLoading}
      isError={isError}
      onRetry={onRetry}
      searchPlaceholder="Search by job, title or unit"
      filters={filters}
      onRowClick={(job) => router.push(`/maintenance/${job.id}`)}
      emptyTitle="No maintenance jobs"
      emptyDescription="Jobs appear here as soon as they are reported."
    />
  );
}
