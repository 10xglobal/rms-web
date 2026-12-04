"use client";

import Link from "next/link";
import {
  AlertCircle,
  CalendarClock,
  ClipboardCheck,
  FileText,
  Handshake,
  Landmark,
  Receipt,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { DateText } from "@/components/common/date-text";
import { IconTile } from "@/components/common/icon-tile";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { Tone } from "@/components/ui/tones";
import { useInvoices } from "@/features/billing/hooks/use-invoices";
import { useReceipts } from "@/features/billing/hooks/use-payments";
import { useLeaseBalance } from "@/features/leases/hooks/use-leases";
import { JobStatusBadge } from "@/features/maintenance/components/job-card";
import { useMaintenanceJobs } from "@/features/maintenance/hooks/use-maintenance";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { formatDate, nowInColombo } from "@/lib/utils";
import { useMyLease, usePendingSignatures } from "../hooks/use-portal";
import { nextDueDate, unpaidInvoices } from "../lib/portal";
import { PortalRow, PortalSection } from "./portal-parts";

function greeting(): string {
  const hour = nowInColombo().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const ACTIONS: { label: string; href: string; icon: LucideIcon; tone: Tone }[] = [
  { label: "Invoices", href: "/billing/invoices", icon: FileText, tone: "blue" },
  { label: "Pay info", href: "/pay-info", icon: Landmark, tone: "green" },
  { label: "Request", href: "/maintenance?new=1", icon: Wrench, tone: "orange" },
  { label: "Documents", href: "/documents", icon: ClipboardCheck, tone: "purple" },
];

/** The tenant landing screen: what they owe, what needs their attention, and shortcuts. */
export function TenantHome() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  const firstName = user?.name.split(" ")[0] ?? "";
  const { lease, isLoading: leaseLoading } = useMyLease();
  const balance = useLeaseBalance(lease?.id);
  const invoices = useInvoices();
  const receipts = useReceipts();
  const jobs = useMaintenanceJobs();
  const pending = usePendingSignatures();

  const items = invoices.data?.items ?? [];
  const due = unpaidInvoices(items);
  const dueDate = nextDueDate(items);
  const overdue = due.some((i) => i.status === "OVERDUE");
  const owed = balance.data?.totalOutstandingCents ?? due.reduce((s, i) => s + i.balanceCents, 0);

  const activity = [
    ...(receipts.data?.items ?? []).map((r) => ({
      key: `r-${r.id}`,
      at: r.issuedAt,
      title: "Payment received",
      subtitle: r.number,
      icon: Receipt,
      tone: "green" as Tone,
      href: `/billing/receipts/${r.id}`,
      trailing: <MoneyText cents={r.amountCents} className="text-sm font-semibold" />,
    })),
    ...(jobs.data?.items ?? []).map((j) => ({
      key: `j-${j.id}`,
      at: j.reportedAt,
      title: j.title,
      subtitle: `Request ${j.number}`,
      icon: Wrench,
      tone: "orange" as Tone,
      href: `/maintenance/${j.id}`,
      trailing: <JobStatusBadge job={j} />,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);

  return (
    <PullToRefresh
      onRefresh={() =>
        invalidate("leases", "invoices", "receipts", "maintenance", "inspections", "settlements")
      }
    >
      <PageHeader
        className="hidden md:flex"
        title={`${greeting()}, ${firstName}`}
        description={lease ? `Unit ${lease.unitNo}` : "Welcome to your tenant portal."}
      />
      <div className="space-y-5 md:space-y-6">
        <section className="relative overflow-clip rounded-3xl bg-navy-800 p-5 text-white shadow-soft">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-clip rounded-3xl"
          >
            <div className="absolute -top-16 -right-12 size-44 rounded-full bg-amber-500/15" />
          </div>
          <div className="relative">
            <p className="text-sm text-white/70 md:hidden">{formatDate(new Date())}</p>
            <h1 className="mt-0.5 text-xl font-bold text-white! md:hidden">
              {greeting()}
              {firstName ? `, ${firstName}` : ""}
            </h1>
            <p className="mt-5 text-xs font-medium text-white/70 md:mt-0">Balance due</p>
            {leaseLoading || invoices.isLoading ? (
              <Skeleton className="mt-2 h-9 w-48 bg-white/15" />
            ) : (
              <p
                className={`tabular mt-1 text-3xl font-bold ${owed > 0 ? "text-amber-500" : "text-white"}`}
              >
                <MoneyText cents={owed} />
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/80">
              {lease && <span>Unit {lease.unitNo}</span>}
              {dueDate ? (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="size-4" aria-hidden="true" />
                  {overdue ? "Was due " : "Next due "}
                  <DateText value={dueDate} className="font-semibold text-white" />
                </span>
              ) : (
                !invoices.isLoading && <span>Nothing due. You are all paid up.</span>
              )}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild variant="secondary" className="min-h-11">
                <Link href="/pay-info">How to pay</Link>
              </Button>
              {due[0] && (
                <Button
                  asChild
                  variant="ghost"
                  className="min-h-11 text-white hover:bg-white/10 hover:text-white"
                >
                  <Link href={`/billing/invoices/${due[0].id}`}>View invoice</Link>
                </Button>
              )}
            </div>
          </div>
        </section>

        {pending.items.length > 0 && (
          <PortalSection title="Needs your signature">
            {pending.items.map((p) => (
              <PortalRow
                key={`${p.kind}-${p.id}`}
                icon={p.kind === "INSPECTION" ? ClipboardCheck : Handshake}
                tone="amber"
                title={p.title}
                subtitle={p.description}
                trailing={<Badge tone="amber">Sign</Badge>}
                href="/sign"
                className="border-amber-300 bg-amber-50/60"
              />
            ))}
          </PortalSection>
        )}

        <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2 md:gap-4">
          {ACTIONS.map((a) => (
            <Link
              key={a.label}
              href={a.href}
              className="flex min-h-[5.25rem] flex-col items-center justify-center gap-2 rounded-2xl border bg-card p-2 text-center shadow-soft transition-colors outline-none hover:bg-info-soft/40 focus-visible:ring-[3px] focus-visible:ring-ring/40 active:bg-info-soft/60"
            >
              <IconTile icon={a.icon} tone={a.tone} />
              <span className="text-xs font-semibold text-navy-800">{a.label}</span>
            </Link>
          ))}
        </nav>

        <PortalSection
          title="Recent activity"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link href="/billing/receipts">See receipts</Link>
            </Button>
          }
        >
          {receipts.isLoading || jobs.isLoading ? (
            Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-16 rounded-2xl" />)
          ) : activity.length === 0 ? (
            <Card className="p-6 text-center text-sm text-muted-foreground">
              <AlertCircle className="mx-auto mb-2 size-5" aria-hidden="true" />
              Payments and maintenance updates will appear here.
            </Card>
          ) : (
            activity.map((a) => (
              <PortalRow
                key={a.key}
                icon={a.icon}
                tone={a.tone}
                title={a.title}
                subtitle={`${a.subtitle} · ${formatDate(a.at)}`}
                trailing={a.trailing}
                href={a.href}
              />
            ))
          )}
        </PortalSection>
      </div>
    </PullToRefresh>
  );
}
