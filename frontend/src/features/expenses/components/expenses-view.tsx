"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ExternalLink, Plus, Receipt, Repeat, Wallet } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type DataTableFilter } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { Fab } from "@/components/common/fab";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { SectionCard } from "@/components/common/section-card";
import { KpiCardSkeleton } from "@/components/common/skeletons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TONES, type Tone } from "@/components/ui/tones";
import type { Expense } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { useTabParam } from "@/hooks/use-tab-param";
import { cn } from "@/lib/utils";
import { toIsoDate } from "@/lib/utils/date";
import { useExpenseCategories, useExpenses } from "../hooks/use-expenses";
import {
  inMonth,
  monthDelta,
  monthLabel,
  monthsWithExpenses,
  previousMonth,
  recurringMonthlyCents,
  totalCents,
  totalsByCategory,
} from "../lib/summary";
import { CategoriesPanel } from "./categories-panel";
import { ExpenseFormDialog } from "./expense-form-dialog";

const TABS = ["expenses", "categories"] as const;
const CATEGORY_TONES: Tone[] = [
  "blue",
  "orange",
  "green",
  "purple",
  "teal",
  "pink",
  "amber",
  "slate",
];
const ALL = "all";

const columns: ColumnDef<Expense, unknown>[] = [
  {
    accessorKey: "date",
    header: "Date",
    enableHiding: false,
    meta: { card: "detail" },
    cell: ({ row }) => <DateText value={row.original.date} />,
  },
  {
    accessorKey: "vendor",
    header: "Paid to",
    meta: { card: "title" },
    cell: ({ row }) => <span className="font-semibold">{row.original.vendor}</span>,
  },
  {
    accessorKey: "description",
    header: "Description",
    meta: { card: "subtitle" },
    cell: ({ row }) => (
      <span className="block max-w-xs truncate md:max-w-sm">{row.original.description}</span>
    ),
  },
  { accessorKey: "categoryName", header: "Category" },
  {
    id: "recurring",
    header: "Repeats",
    accessorFn: (e) => (e.recurring ? "yes" : "no"),
    cell: ({ row }) =>
      row.original.recurring ? (
        <Badge tone="blue">
          <Repeat className="size-3" /> Monthly
        </Badge>
      ) : (
        <span className="text-muted-foreground">One off</span>
      ),
  },
  {
    id: "receipt",
    header: "Receipt",
    enableSorting: false,
    accessorFn: (e) => (e.receiptFile ? "yes" : "no"),
    cell: ({ row }) =>
      row.original.receiptFile ? (
        <a
          href={row.original.receiptFile.url}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          className="inline-flex min-h-11 items-center gap-1 font-medium text-info lg:min-h-0"
        >
          View <ExternalLink className="size-3.5" />
        </a>
      ) : (
        <span className="text-muted-foreground">None</span>
      ),
  },
  {
    accessorKey: "amountCents",
    header: "Amount",
    meta: { card: "trailing" },
    cell: ({ row }) => <MoneyText cents={row.original.amountCents} className="font-semibold" />,
  },
];

function MonthlyTotals({
  expenses,
  months,
  selected,
  onSelect,
}: {
  expenses: Expense[];
  months: string[];
  selected: string;
  onSelect: (month: string) => void;
}) {
  const rows = months.slice(0, 6).map((month) => ({
    month,
    total: totalCents(inMonth(expenses, month)),
  }));
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <SectionCard title="Monthly totals">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No expenses recorded yet.</p>
      ) : (
        <ul className="space-y-1">
          {rows.map((row) => {
            const active = row.month === selected;
            return (
              <li key={row.month}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelect(active ? ALL : row.month)}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                    active ? "bg-info-soft" : "hover:bg-muted",
                  )}
                >
                  <span className="w-16 shrink-0 text-xs font-medium text-muted-foreground">
                    {monthLabel(row.month)}
                  </span>
                  <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-info"
                      style={{ width: `${Math.max(3, (row.total / max) * 100)}%` }}
                    />
                  </span>
                  <MoneyText cents={row.total} className="text-xs font-semibold" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}

function CategoryBreakdown({ expenses, label }: { expenses: Expense[]; label: string }) {
  const rows = totalsByCategory(expenses);
  return (
    <SectionCard title={`By category, ${label}`}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No expenses in this period.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((row, index) => (
            <li key={row.categoryId}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium">{row.name}</span>
                <MoneyText cents={row.totalCents} className="shrink-0 font-semibold" />
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      TONES[CATEGORY_TONES[index % CATEGORY_TONES.length]].dot,
                    )}
                    style={{ width: `${Math.max(2, row.percent)}%` }}
                  />
                </span>
                <span className="tabular w-10 text-right text-xs text-muted-foreground">
                  {row.percent.toFixed(0)}%
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function ExpensesContent() {
  const router = useRouter();
  const params = useSearchParams();
  const invalidate = useInvalidate();
  const { user } = useAuth();
  const canWrite = user?.role === "SUPER_ADMIN" || user?.role === "ACCOUNTANT";
  const [tab, setTab] = useTabParam(TABS);
  const { data, isLoading, isError, refetch } = useExpenses();
  const categories = useExpenseCategories();
  const expenses = useMemo(() => data?.items ?? [], [data]);
  const months = useMemo(() => monthsWithExpenses(expenses), [expenses]);

  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [creatingCategory, setCreatingCategory] = useState(false);

  const currentMonth = toIsoDate(new Date()).slice(0, 7);
  const month = picked ?? (months.includes(currentMonth) ? currentMonth : (months[0] ?? ALL));
  const inPeriod = useMemo(
    () => (month === ALL ? expenses : inMonth(expenses, month)),
    [expenses, month],
  );
  const periodLabel = month === ALL ? "all time" : monthLabel(month);
  const periodTotal = totalCents(inPeriod);
  const delta =
    month === ALL
      ? undefined
      : monthDelta(periodTotal, totalCents(inMonth(expenses, previousMonth(month))));
  const recurringPerMonth = useMemo(() => recurringMonthlyCents(expenses), [expenses]);

  const filters = useMemo<DataTableFilter[]>(
    () => [
      {
        columnId: "categoryName",
        label: "Category",
        options: (categories.data ?? []).map((c) => ({ label: c.name, value: c.name })),
      },
      {
        columnId: "recurring",
        label: "Repeats",
        options: [
          { label: "Monthly", value: "yes" },
          { label: "One off", value: "no" },
        ],
      },
    ],
    [categories.data],
  );

  const creatingExpense = canWrite && params.get("new") === "1";
  const dialogOpen = creatingExpense || editing !== null;
  function closeDialog() {
    if (editing) setEditing(null);
    else router.replace("/expenses", { scroll: false });
  }

  return (
    <PullToRefresh onRefresh={() => invalidate("expenses", "expense-categories")}>
      <PageHeader
        title="Expenses"
        description="Operating costs of the housing complex."
        actions={
          <>
            <NativeSelect
              aria-label="Month"
              value={month}
              onChange={(e) => setPicked(e.target.value)}
              className="md:w-44"
            >
              <option value={ALL}>All months</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </NativeSelect>
            {canWrite && (
              <Button asChild className="hidden lg:inline-flex">
                <Link href="/expenses?new=1">
                  <Plus /> Add expense
                </Link>
              </Button>
            )}
          </>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="expenses">Expenses</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
        </TabsList>

        <TabsContent value="expenses" className="space-y-4 md:space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
            {isLoading ? (
              <>
                <KpiCardSkeleton />
                <KpiCardSkeleton />
                <KpiCardSkeleton />
              </>
            ) : (
              <>
                <KpiCard
                  label={month === ALL ? "Total, all time" : `Total, ${monthLabel(month)}`}
                  value={<MoneyText cents={periodTotal} />}
                  icon={Wallet}
                  tone="pink"
                  delta={delta}
                  deltaInverted
                  hint={delta === undefined ? undefined : "against the month before"}
                  className="col-span-2 lg:col-span-1"
                />
                <KpiCard
                  label="Recurring each month"
                  value={<MoneyText cents={recurringPerMonth} />}
                  icon={Repeat}
                  tone="blue"
                />
                <KpiCard
                  label="Expenses"
                  value={inPeriod.length}
                  icon={Receipt}
                  tone="orange"
                  hint={periodLabel}
                />
              </>
            )}
          </div>

          <div className="grid gap-4 md:gap-6 lg:grid-cols-2">
            <MonthlyTotals
              expenses={expenses}
              months={months}
              selected={month}
              onSelect={setPicked}
            />
            <CategoryBreakdown expenses={inPeriod} label={periodLabel} />
          </div>

          <DataTable
            columns={columns}
            data={inPeriod}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => void refetch()}
            searchPlaceholder="Search by vendor, description or category"
            filters={filters}
            onRowClick={canWrite ? setEditing : undefined}
            emptyTitle="No expenses found"
            emptyDescription={
              month === ALL
                ? "Add an expense to start tracking costs."
                : `Nothing was spent in ${monthLabel(month)}, or the filters hide it.`
            }
          />
        </TabsContent>

        <TabsContent value="categories">
          <CategoriesPanel
            expenses={expenses}
            canEdit={canWrite}
            creating={creatingCategory}
            onCreatingChange={setCreatingCategory}
          />
        </TabsContent>
      </Tabs>

      {canWrite && (
        <ExpenseFormDialog open={dialogOpen} expense={editing ?? undefined} onClose={closeDialog} />
      )}
      {canWrite &&
        (tab === "categories" ? (
          <Fab label="New category" icon={Plus} onClick={() => setCreatingCategory(true)} />
        ) : (
          <Fab label="Add expense" icon={Plus} href="/expenses?new=1" />
        ))}
    </PullToRefresh>
  );
}

/** `?new=1` opens the add dialog and `?tab=` picks the tab, so the content sits inside Suspense. */
export function ExpensesView() {
  return (
    <Suspense fallback={null}>
      <ExpensesContent />
    </Suspense>
  );
}
