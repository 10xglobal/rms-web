"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { ChevronRight, Handshake, HandCoins, LogOut, ShieldCheck, Wallet } from "lucide-react";
import { DataTable, type DataTableFilter } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { IconTile } from "@/components/common/icon-tile";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { StatusBadge } from "@/components/common/status-badge";
import { DateText } from "@/components/common/date-text";
import { SETTLEMENT_STATUSES, type DepositSettlement } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { cn } from "@/lib/utils";
import { useLeases } from "@/features/leases/hooks/use-leases";
import { useSettlements } from "../hooks/use-settlements";
import { describeOutcome } from "../lib/settlement";

function Outcome({ settlement }: { settlement: DepositSettlement }) {
  const outcome = describeOutcome(settlement.refundCents);
  return (
    <span
      className={cn(
        "inline-flex flex-col",
        outcome.outcome === "REFUND" && "text-success-strong",
        outcome.outcome === "BALANCE_DUE" && "text-danger-strong",
      )}
    >
      <MoneyText cents={outcome.amountCents} className="font-semibold" />
      <span className="text-xs font-medium">
        {outcome.outcome === "REFUND"
          ? "Refund"
          : outcome.outcome === "BALANCE_DUE"
            ? "Balance due"
            : "Nil"}
      </span>
    </span>
  );
}

const columns: ColumnDef<DepositSettlement, unknown>[] = [
  {
    accessorKey: "unitNo",
    header: "Unit",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.unitNo}</span>,
  },
  { accessorKey: "tenantName", header: "Tenant", meta: { card: "subtitle" } },
  {
    accessorKey: "depositCents",
    header: "Deposit",
    cell: ({ row }) => <MoneyText cents={row.original.depositCents} />,
  },
  {
    accessorKey: "refundCents",
    header: "Outcome",
    cell: ({ row }) => <Outcome settlement={row.original} />,
  },
  {
    accessorKey: "status",
    header: "Status",
    meta: { card: "trailing" },
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "createdAt",
    header: "Prepared",
    cell: ({ row }) => <DateText value={row.original.createdAt} />,
  },
];

/** Leases that are moving out, as tappable cards. Not shown to the accountant (no lease access). */
function MovingOut() {
  const { data, isLoading } = useLeases({ page: 1, pageSize: 100, status: "MOVE_OUT" });
  const settlements = useSettlements();
  const started = new Set(settlements.data?.items.map((s) => s.leaseId));
  const leases = data?.items ?? [];
  if (isLoading || leases.length === 0) return null;
  return (
    <section aria-label="Moving out" className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-navy-800">Moving out</h2>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {leases.map((lease) => (
          <li key={lease.id}>
            <Link
              href={`/settlements/${lease.id}`}
              className="flex min-h-16 items-center gap-3 rounded-2xl border bg-card p-3 shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
            >
              <IconTile icon={LogOut} tone="orange" variant="soft" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Unit {lease.unitNo}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {lease.tenantName}
                  {lease.moveOutDate && (
                    <>
                      , out on <DateText value={lease.moveOutDate} />
                    </>
                  )}
                </span>
                <span className="mt-0.5 block text-xs font-medium text-warning-strong">
                  {started.has(lease.id)
                    ? "Settlement in progress"
                    : "Inspection and settlement to do"}
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SettlementsView() {
  const router = useRouter();
  const invalidate = useInvalidate();
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useSettlements();
  const role = user?.role;
  const items = useMemo(() => data?.items ?? [], [data]);

  const kpis = useMemo(() => {
    const pending = items.filter((s) => s.status === "PENDING_APPROVAL").length;
    const done = items.filter((s) => s.status === "COMPLETED");
    return {
      open: items.filter((s) => s.status !== "COMPLETED").length,
      pending,
      completed: done.length,
      refunds: done.filter((s) => s.refundCents > 0).reduce((n, s) => n + s.refundCents, 0),
    };
  }, [items]);

  const filters = useMemo<DataTableFilter[]>(
    () => [
      {
        columnId: "status",
        label: "Status",
        options: SETTLEMENT_STATUSES.map((s) => ({
          label:
            s === "PENDING_APPROVAL" ? "Pending approval" : s.charAt(0) + s.slice(1).toLowerCase(),
          value: s,
        })),
      },
    ],
    [],
  );

  return (
    <PullToRefresh onRefresh={() => invalidate("settlements", "leases")}>
      <PageHeader
        title="Settlements"
        description={
          role === "TENANT"
            ? "Your move-out and deposit settlement. Review it and sign."
            : "Move-outs and deposit settlements, from inspection to refund."
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <KpiCard label="Open" value={kpis.open} icon={Handshake} tone="orange" />
        <KpiCard label="Awaiting approval" value={kpis.pending} icon={ShieldCheck} tone="purple" />
        <KpiCard label="Completed" value={kpis.completed} icon={HandCoins} tone="green" />
        <KpiCard
          label="Refunded"
          value={<MoneyText cents={kpis.refunds} />}
          icon={Wallet}
          tone="teal"
        />
      </div>
      {role !== "ACCOUNTANT" && <MovingOut />}
      {!isLoading && items.length === 0 ? (
        <EmptyState
          icon={Handshake}
          tone="green"
          title="No settlements yet"
          description={
            role === "TENANT"
              ? "Your settlement appears here once your move-out starts."
              : "A settlement starts when a tenant moves out. Terminate the lease to begin."
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={items}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          searchPlaceholder="Search by unit or tenant"
          filters={filters}
          onRowClick={(settlement) => router.push(`/settlements/${settlement.leaseId}`)}
          emptyTitle="No settlements"
          emptyDescription="Nothing matches the search or filters."
        />
      )}
    </PullToRefresh>
  );
}
