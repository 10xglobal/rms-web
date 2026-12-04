"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BookOpen, HandCoins, Search, Wallet } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { ALL_ROWS } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { LedgerEntriesTable } from "@/features/leases/components/ledger-table";
import { useLeaseBalance, useLeaseLedger, useLeases } from "@/features/leases/hooks/use-leases";
import { recordPaymentHref } from "../lib/links";

function LedgerContent() {
  const params = useSearchParams();
  const invalidate = useInvalidate();
  const { user } = useAuth();
  const leases = useLeases();
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(params.get("leaseId"));
  const canRecord = user?.role === "SUPER_ADMIN" || user?.role === "ACCOUNTANT";
  const isTenant = user?.role === "TENANT";

  // Newest leases first so a tenant who moved units sees the current one on top.
  const all = useMemo(
    () => [...(leases.data?.items ?? [])].sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [leases.data],
  );
  const q = query.trim().toLowerCase();
  const options = q
    ? all.filter(
        (l) => l.tenantName.toLowerCase().includes(q) || l.unitNo.toLowerCase().includes(q),
      )
    : all;
  const leaseId = chosen && all.some((l) => l.id === chosen) ? chosen : (all[0]?.id ?? "");
  const lease = all.find((l) => l.id === leaseId);

  const balance = useLeaseBalance(leaseId || undefined);
  const ledger = useLeaseLedger(leaseId || undefined, ALL_ROWS);
  const entries = ledger.data?.items ?? [];
  const totals = entries.reduce(
    (t, e) => ({ charged: t.charged + e.debitCents, paid: t.paid + e.creditCents }),
    { charged: 0, paid: 0 },
  );
  const balanceCents = balance.data?.ledgerBalanceCents ?? 0;

  return (
    <PullToRefresh onRefresh={() => invalidate("leases")}>
      <PageHeader
        title={isTenant ? "My ledger" : "Tenant ledger"}
        description="Every charge and payment on a lease, with the running balance."
        actions={
          canRecord &&
          lease && (
            <Button asChild className="hidden lg:inline-flex">
              <Link href={recordPaymentHref({ leaseId: lease.id })}>
                <HandCoins /> Record payment
              </Link>
            </Button>
          )
        }
      />

      {leases.isLoading ? (
        <Skeleton className="h-40 w-full rounded-2xl" />
      ) : all.length === 0 ? (
        <SectionCard>
          <EmptyState
            icon={BookOpen}
            title="No leases yet"
            description="A ledger starts when a lease is created."
          />
        </SectionCard>
      ) : (
        <div className="space-y-4">
          <SectionCard>
            <div className="grid gap-3 md:grid-cols-2 md:items-end">
              {!isTenant && all.length > 1 && (
                <div className="space-y-1.5">
                  <Label htmlFor="ledger-search">Find a tenant</Label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="ledger-search"
                      type="search"
                      inputMode="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Tenant or unit"
                      className="pl-9"
                    />
                  </div>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="ledger-lease">Lease</Label>
                <NativeSelect
                  id="ledger-lease"
                  value={leaseId}
                  onChange={(e) => setChosen(e.target.value)}
                >
                  {(options.some((l) => l.id === leaseId)
                    ? options
                    : [...options, ...(lease ? [lease] : [])]
                  ).map((l) => (
                    <option key={l.id} value={l.id}>
                      Unit {l.unitNo}, {l.tenantName}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
          </SectionCard>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
            <KpiCard
              label={balanceCents < 0 ? "Credit" : "Balance owed"}
              value={<MoneyText cents={Math.abs(balanceCents)} />}
              icon={Wallet}
              tone={balanceCents > 0 ? "red" : "green"}
              className="col-span-2 lg:col-span-1"
            />
            <KpiCard
              label="Total charged"
              value={<MoneyText cents={totals.charged} />}
              tone="blue"
            />
            <KpiCard label="Total paid" value={<MoneyText cents={totals.paid} />} tone="green" />
          </div>

          <LedgerEntriesTable
            entries={entries}
            isLoading={ledger.isLoading}
            isError={ledger.isError}
            onRetry={() => void ledger.refetch()}
          />

          {canRecord && lease && (
            <div className="lg:hidden">
              <Button asChild size="lg" className="w-full">
                <Link href={recordPaymentHref({ leaseId: lease.id })}>
                  <HandCoins /> Record payment
                </Link>
              </Button>
            </div>
          )}
        </div>
      )}
    </PullToRefresh>
  );
}

/** `?leaseId=` preselects a lease, so the content sits inside Suspense. */
export function LedgerView() {
  return (
    <Suspense fallback={null}>
      <LedgerContent />
    </Suspense>
  );
}
