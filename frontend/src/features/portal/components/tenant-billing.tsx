"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { FileText, Receipt } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { StatusBadge } from "@/components/common/status-badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useInvoices } from "@/features/billing/hooks/use-invoices";
import { useReceipts } from "@/features/billing/hooks/use-payments";
import { INVOICE_TYPE_LABELS, METHOD_LABELS, formatPeriod } from "@/features/billing/lib/labels";
import { useInvalidate } from "@/lib/query/invalidate";
import { cn, formatDate } from "@/lib/utils";
import { PortalRow } from "./portal-parts";

type Filter = "all" | "unpaid" | "paid";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "unpaid", label: "Unpaid" },
  { key: "paid", label: "Paid" },
];

function Segment({ active }: { active: "invoices" | "receipts" }) {
  const base =
    "flex min-h-11 items-center justify-center rounded-xl border text-sm font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40";
  return (
    <nav aria-label="Billing" className="mb-4 grid grid-cols-2 gap-2">
      <Link
        href="/billing/invoices"
        aria-current={active === "invoices" ? "page" : undefined}
        className={cn(
          base,
          active === "invoices"
            ? "border-navy-800 bg-navy-800 text-white"
            : "bg-card text-navy-800",
        )}
      >
        Invoices
      </Link>
      <Link
        href="/billing/receipts"
        aria-current={active === "receipts" ? "page" : undefined}
        className={cn(
          base,
          active === "receipts"
            ? "border-navy-800 bg-navy-800 text-white"
            : "bg-card text-navy-800",
        )}
      >
        Receipts
      </Link>
    </nav>
  );
}

function ListSkeleton() {
  return (
    <>
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-16 rounded-2xl" />
      ))}
    </>
  );
}

const GRID = "space-y-2 md:grid md:grid-cols-2 md:gap-3 md:space-y-0 lg:grid-cols-3";

/** The tenant invoices as cards at every width, with a quick Unpaid and Paid filter. */
export function TenantInvoices() {
  const invalidate = useInvalidate();
  const { data, isLoading } = useInvoices();
  const [filter, setFilter] = useState<Filter>("all");
  const shown = useMemo(() => {
    const items = (data?.items ?? [])
      .filter((i) => i.status !== "DRAFT" && i.status !== "VOID")
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
    if (filter === "unpaid") return items.filter((i) => i.balanceCents > 0);
    if (filter === "paid") return items.filter((i) => i.balanceCents === 0);
    return items;
  }, [data, filter]);

  return (
    <PullToRefresh onRefresh={() => invalidate("invoices")}>
      <PageHeader
        title="My invoices"
        description="Rent and other charges, with what you have paid."
      />
      <Segment active="invoices" />
      <div role="group" aria-label="Filter invoices" className="mb-4 flex gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "min-h-11 rounded-full border px-4 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
              filter === f.key ? "border-amber-500 bg-amber-50 text-navy-800" : "bg-card",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className={GRID}>
        {isLoading ? (
          <ListSkeleton />
        ) : shown.length === 0 ? (
          <Card className="md:col-span-full">
            <EmptyState
              icon={FileText}
              title="No invoices here"
              description="Invoices appear when the office bills your rent."
            />
          </Card>
        ) : (
          shown.map((i) => (
            <PortalRow
              key={i.id}
              icon={FileText}
              tone={i.status === "OVERDUE" ? "red" : "blue"}
              title={i.number}
              subtitle={`${INVOICE_TYPE_LABELS[i.type]} ${formatPeriod(i.period)} · due ${formatDate(i.dueDate)}`}
              trailing={
                <span className="flex flex-col items-end gap-1">
                  <MoneyText cents={i.amountCents} className="text-sm font-semibold" />
                  <StatusBadge status={i.status} />
                </span>
              }
              href={`/billing/invoices/${i.id}`}
            />
          ))
        )}
      </div>
    </PullToRefresh>
  );
}

/** The tenant receipts as cards at every width. */
export function TenantReceipts() {
  const invalidate = useInvalidate();
  const { data, isLoading } = useReceipts();
  const items = data?.items ?? [];

  return (
    <PullToRefresh onRefresh={() => invalidate("receipts")}>
      <PageHeader title="My receipts" description="Proof of every payment the office received." />
      <Segment active="receipts" />
      <div className={GRID}>
        {isLoading ? (
          <ListSkeleton />
        ) : items.length === 0 ? (
          <Card className="md:col-span-full">
            <EmptyState
              icon={Receipt}
              tone="green"
              title="No receipts yet"
              description="A receipt is issued each time the office records a payment."
            />
          </Card>
        ) : (
          items.map((r) => (
            <PortalRow
              key={r.id}
              icon={Receipt}
              tone="green"
              title={r.number}
              subtitle={`${formatDate(r.issuedAt)} · ${METHOD_LABELS[r.method]}`}
              trailing={<MoneyText cents={r.amountCents} className="text-sm font-semibold" />}
              href={`/billing/receipts/${r.id}`}
            />
          ))
        )}
      </div>
    </PullToRefresh>
  );
}
