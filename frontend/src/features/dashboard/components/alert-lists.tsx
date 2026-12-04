"use client";

import { useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, ReceiptText, Wrench } from "lucide-react";
import type {
  DashboardSummary,
  MaintenancePriority,
  MaintenanceJob,
  OverdueTenant,
  Payment,
} from "@/lib/api/types";
import { DateText } from "@/components/common/date-text";
import { IconTile } from "@/components/common/icon-tile";
import { MoneyText } from "@/components/common/money-text";
import { StatusBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import type { Tone } from "@/components/ui/tones";
import { cn } from "@/lib/utils";
import { ListCard, ListRow } from "./list-card";

const EXPIRY_WINDOWS = [30, 60, 90] as const;
type ExpiryWindow = (typeof EXPIRY_WINDOWS)[number];
const EXPIRY_ROWS_SHOWN = 5;

function expiryTone(days: number): Tone {
  if (days <= 30) return "red";
  if (days <= 60) return "orange";
  return "blue";
}

export function ExpiringLeasesCard({ data }: { data: DashboardSummary["expiringLeases"] }) {
  const [window, setWindow] = useState<ExpiryWindow>(90);
  const counts: Record<ExpiryWindow, number> = {
    30: data.within30,
    60: data.within60,
    90: data.within90,
  };
  const rows = data.upcoming.filter((l) => l.daysToExpiry <= window).slice(0, EXPIRY_ROWS_SHOWN);

  return (
    <ListCard
      title="Leases expiring"
      description="Active leases ending soon"
      viewAllHref="/leases"
      toolbar={
        <div
          role="tablist"
          aria-label="Expiry window"
          className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
        >
          {EXPIRY_WINDOWS.map((w) => (
            <button
              key={w}
              type="button"
              role="tab"
              id={`expiry-tab-${w}`}
              aria-selected={window === w}
              aria-controls="expiry-panel"
              onClick={() => setWindow(w)}
              className={cn(
                "min-h-11 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 lg:min-h-0",
                window === w
                  ? "bg-card text-navy-800 shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {w} days ({counts[w]})
            </button>
          ))}
        </div>
      }
      isEmpty={rows.length === 0}
      emptyIcon={CalendarClock}
      emptyTitle={`No leases expiring in ${window} days`}
      emptyDescription="Nothing needs renewal in this window."
    >
      <div role="tabpanel" id="expiry-panel" aria-labelledby={`expiry-tab-${window}`}>
        <ul className="divide-y">
          {rows.map((l) => (
            <ListRow
              key={l.leaseId}
              tile={
                <IconTile icon={CalendarClock} tone={expiryTone(l.daysToExpiry)} variant="soft" />
              }
              title={`${l.unitNo} · ${l.tenantName}`}
              subtitle={
                <>
                  Ends <DateText value={l.endDate} />
                </>
              }
              trailing={
                <Badge tone={expiryTone(l.daysToExpiry)}>
                  {l.daysToExpiry === 0 ? "Today" : `${l.daysToExpiry} days`}
                </Badge>
              }
            />
          ))}
        </ul>
      </div>
    </ListCard>
  );
}

export function TopOverdueCard({ tenants }: { tenants: OverdueTenant[] }) {
  return (
    <ListCard
      title="Top overdue tenants"
      description="Largest unpaid balances"
      viewAllHref="/billing/invoices"
      isEmpty={tenants.length === 0}
      emptyIcon={CheckCircle2}
      emptyTitle="No overdue tenants"
      emptyDescription="Every tenant is up to date."
    >
      <ul className="divide-y">
        {tenants.map((t) => (
          <ListRow
            key={t.leaseId}
            tile={<IconTile icon={AlertTriangle} tone="red" variant="soft" />}
            title={`${t.unitNo} · ${t.tenantName}`}
            subtitle={`${t.overdueInvoiceCount} overdue ${t.overdueInvoiceCount === 1 ? "invoice" : "invoices"}, oldest ${t.daysOverdue} days`}
            trailing={
              <MoneyText cents={t.overdueCents} className="text-sm font-bold text-danger-strong" />
            }
          />
        ))}
      </ul>
    </ListCard>
  );
}

function methodLabel(method: string): string {
  const text = method.replace(/_/g, " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function RecentPaymentsCard({ payments }: { payments: Payment[] }) {
  return (
    <ListCard
      title="Recent payments"
      description="Newest first, within the selected range"
      viewAllHref="/billing/payments"
      isEmpty={payments.length === 0}
      emptyIcon={ReceiptText}
      emptyTone="blue"
      emptyTitle="No payments in this range"
      emptyDescription="Recorded payments will appear here."
    >
      <ul className="divide-y">
        {payments.map((p) => (
          <ListRow
            key={p.id}
            tile={<IconTile icon={ReceiptText} tone="green" variant="soft" />}
            title={`${p.unitNo} · ${p.tenantName}`}
            subtitle={
              <>
                <DateText value={p.paidAt} /> · {methodLabel(p.method)}
              </>
            }
            trailing={
              <MoneyText cents={p.amountCents} className="text-sm font-bold text-success-strong" />
            }
          />
        ))}
      </ul>
    </ListCard>
  );
}

const PRIORITY_TONE: Record<MaintenancePriority, Tone> = {
  URGENT: "red",
  HIGH: "orange",
  MEDIUM: "blue",
  LOW: "slate",
};

export function OpenMaintenanceCard({
  jobs,
  totalOpen,
}: {
  jobs: MaintenanceJob[];
  totalOpen: number;
}) {
  return (
    <ListCard
      title="Open maintenance jobs"
      description={totalOpen > 0 ? `${totalOpen} open, urgent first` : "Nothing waiting"}
      viewAllHref="/maintenance"
      isEmpty={jobs.length === 0}
      emptyIcon={Wrench}
      emptyTitle="No open jobs"
      emptyDescription="New requests will show up here."
    >
      <ul className="divide-y">
        {jobs.map((j) => (
          <ListRow
            key={j.id}
            tile={<IconTile icon={Wrench} tone={PRIORITY_TONE[j.priority]} variant="soft" />}
            title={j.title}
            subtitle={`${j.unitNo} · ${j.number}`}
            trailing={
              <div className="flex flex-col items-end gap-1">
                <Badge tone={PRIORITY_TONE[j.priority]}>{methodLabel(j.priority)}</Badge>
                <StatusBadge status={j.status} />
              </div>
            }
          />
        ))}
      </ul>
    </ListCard>
  );
}
