"use client";

import { Suspense, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ClipboardList,
  Columns3,
  FilePlus2,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  TriangleAlert,
  Wrench,
  Zap,
} from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { Fab } from "@/components/common/fab";
import { KpiCard } from "@/components/common/kpi-card";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { CardListSkeleton } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { TONES } from "@/components/ui/tones";
import { MAINTENANCE_PRIORITIES, type MaintenanceJob } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { cn } from "@/lib/utils";
import { toIsoDate } from "@/lib/utils/date";
import { useMaintenanceJobs, useMaintenanceStaff } from "../hooks/use-maintenance";
import {
  JOB_GROUPS,
  NO_FILTERS,
  PRIORITY_LABELS,
  activeFilterCount,
  canInvoice,
  filterJobs,
  groupJobs,
  type JobFilters,
  type JobGroup,
} from "../lib/jobs";
import { JobCard } from "./job-card";
import { JobFormDialog } from "./job-form-dialog";
import { JobsTable } from "./jobs-table";

/** Cards shown per list before "Show more", so a year of closed jobs never floods the screen. */
const PAGE = 12;

type View = "board" | "table";

function JobList({
  jobs,
  limit = PAGE,
  emptyTitle,
  emptyDescription,
}: {
  jobs: MaintenanceJob[];
  limit?: number;
  emptyTitle: string;
  emptyDescription?: string;
}) {
  const [shown, setShown] = useState(limit);
  if (jobs.length === 0) {
    return (
      <EmptyState
        icon={Wrench}
        tone="orange"
        title={emptyTitle}
        description={emptyDescription}
        className="py-10"
      />
    );
  }
  return (
    <div className="space-y-3">
      {jobs.slice(0, shown).map((job) => (
        <JobCard key={job.id} job={job} />
      ))}
      {jobs.length > shown && (
        <Button variant="outline" className="w-full" onClick={() => setShown(shown + PAGE)}>
          Show more ({jobs.length - shown} left)
        </Button>
      )}
    </div>
  );
}

/** Four equal tabs that always fit a phone: the count on top, the label under it. */
function StatusTabs({
  value,
  onChange,
  counts,
}: {
  value: JobGroup;
  onChange: (group: JobGroup) => void;
  counts: Record<JobGroup, number>;
}) {
  return (
    <div
      role="tablist"
      aria-label="Job status"
      className="grid grid-cols-4 gap-1 rounded-2xl bg-muted p-1"
    >
      {JOB_GROUPS.map((group) => {
        const active = group.key === value;
        return (
          <button
            key={group.key}
            type="button"
            role="tab"
            id={`jobs-tab-${group.key}`}
            aria-selected={active}
            aria-controls="jobs-tabpanel"
            onClick={() => onChange(group.key)}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center rounded-xl px-1 py-1.5 transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
              active ? "bg-card shadow-soft" : "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "tabular text-lg leading-tight font-bold",
                active && TONES[group.tone].text,
              )}
            >
              {counts[group.key]}
            </span>
            <span className="text-[11px] leading-tight font-medium">{group.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Board({ groups }: { groups: Record<JobGroup, MaintenanceJob[]> }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
      {JOB_GROUPS.map((group) => (
        <section
          key={group.key}
          aria-label={group.label}
          className="min-w-0 rounded-2xl bg-muted/60 p-3"
        >
          <header className="mb-3 flex items-center gap-2 px-1">
            <span className={cn("size-2.5 rounded-full", TONES[group.tone].dot)} />
            <h2 className="text-sm font-semibold">{group.label}</h2>
            <span className="tabular ml-auto rounded-full bg-card px-2 py-0.5 text-xs font-semibold">
              {groups[group.key].length}
            </span>
          </header>
          <JobList
            jobs={groups[group.key]}
            limit={6}
            emptyTitle="Nothing here"
            emptyDescription="Jobs move across as they progress."
          />
        </section>
      ))}
    </div>
  );
}

interface FilterControls {
  filters: JobFilters;
  onChange: (next: JobFilters) => void;
  showChargeable: boolean;
  staff: { id: string; name: string }[] | undefined;
  showAssignee: boolean;
}

function FilterSelects({
  idPrefix,
  controls,
  labelled = false,
}: {
  idPrefix: string;
  controls: FilterControls;
  /** Show a visible label above each select, for the phone sheet. */
  labelled?: boolean;
}) {
  const { filters, onChange, showChargeable, showAssignee, staff } = controls;
  const field = (id: string, label: string, select: ReactNode) =>
    labelled ? (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{label}</Label>
        {select}
      </div>
    ) : (
      select
    );
  return (
    <>
      {field(
        `${idPrefix}-priority`,
        "Priority",
        <NativeSelect
          id={`${idPrefix}-priority`}
          aria-label="Priority"
          value={filters.priority}
          onChange={(e) =>
            onChange({ ...filters, priority: e.target.value as JobFilters["priority"] })
          }
        >
          <option value="">{labelled ? "All priorities" : "Priority: All"}</option>
          {MAINTENANCE_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABELS[p]}
            </option>
          ))}
        </NativeSelect>,
      )}
      {showChargeable &&
        field(
          `${idPrefix}-chargeable`,
          "Chargeable to tenant",
          <NativeSelect
            id={`${idPrefix}-chargeable`}
            aria-label="Chargeable to tenant"
            value={filters.chargeable}
            onChange={(e) =>
              onChange({ ...filters, chargeable: e.target.value as JobFilters["chargeable"] })
            }
          >
            <option value="">{labelled ? "Any" : "Chargeable: Any"}</option>
            <option value="yes">Chargeable to tenant</option>
            <option value="no">Not chargeable</option>
          </NativeSelect>,
        )}
      {showAssignee &&
        field(
          `${idPrefix}-assignee`,
          "Assigned to",
          <NativeSelect
            id={`${idPrefix}-assignee`}
            aria-label="Assigned to"
            value={filters.assignee}
            onChange={(e) => onChange({ ...filters, assignee: e.target.value })}
          >
            <option value="">{labelled ? "Anyone" : "Assigned to: Anyone"}</option>
            <option value="none">Unassigned</option>
            {staff?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>,
        )}
    </>
  );
}

function MaintenanceContent() {
  const router = useRouter();
  const params = useSearchParams();
  const invalidate = useInvalidate();
  const { user } = useAuth();
  const role = user?.role;
  const isMaintenance = role === "MAINTENANCE";
  const canCreate = role === "SUPER_ADMIN" || role === "MANAGER";
  const { data, isLoading, isError, refetch } = useMaintenanceJobs();
  const staff = useMaintenanceStaff(canCreate);

  const [view, setView] = useState<View>("board");
  const [filters, setFilters] = useState<JobFilters>(NO_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [tab, setTab] = useState<JobGroup | null>(null);

  const jobs = useMemo(() => data?.items ?? [], [data]);
  const visible = useMemo(() => filterJobs(jobs, filters), [jobs, filters]);
  const groups = useMemo(() => groupJobs(visible), [visible]);
  const counts = {
    REPORTED: groups.REPORTED.length,
    ASSIGNED: groups.ASSIGNED.length,
    IN_PROGRESS: groups.IN_PROGRESS.length,
    CLOSED: groups.CLOSED.length,
  };
  // Open on the first tab that has something, until the user picks one.
  const activeTab: JobGroup = tab ?? JOB_GROUPS.find((g) => counts[g.key] > 0)?.key ?? "REPORTED";
  const activeGroup = JOB_GROUPS.find((g) => g.key === activeTab) ?? JOB_GROUPS[0];

  const kpis = useMemo(() => {
    const all = groupJobs(jobs);
    const open = [...all.REPORTED, ...all.ASSIGNED, ...all.IN_PROGRESS];
    const month = toIsoDate(new Date()).slice(0, 7);
    return {
      open: open.length,
      inProgress: all.IN_PROGRESS.length,
      urgent: open.filter((j) => j.priority === "URGENT").length,
      toInvoice: jobs.filter(canInvoice).length,
      doneThisMonth: jobs.filter(
        (j) => j.status === "COMPLETED" && j.completedAt?.startsWith(month),
      ).length,
    };
  }, [jobs]);

  const controls: FilterControls = {
    filters,
    onChange: setFilters,
    showChargeable: !isMaintenance,
    showAssignee: canCreate,
    staff: staff.data,
  };
  const filterCount = activeFilterCount(filters);
  const tableView = view === "table";

  return (
    <PullToRefresh onRefresh={() => invalidate("maintenance")}>
      <PageHeader
        title={isMaintenance ? "My jobs" : "Maintenance"}
        description={
          isMaintenance
            ? "Jobs assigned to you. Update the status, add costs and photos."
            : "Maintenance jobs from report to invoice."
        }
        actions={
          <>
            <div
              role="group"
              aria-label="View"
              className="hidden gap-1 rounded-xl bg-muted p-1 md:flex"
            >
              {(
                [
                  { key: "board", label: "Board", icon: Columns3 },
                  { key: "table", label: "Table", icon: List },
                ] as const
              ).map(({ key, label, icon: Icon }) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={view === key ? "default" : "ghost"}
                  aria-pressed={view === key}
                  className="lg:h-8"
                  onClick={() => setView(key)}
                >
                  <Icon /> {label}
                </Button>
              ))}
            </div>
            {canCreate && (
              <Button asChild className="hidden lg:inline-flex">
                <Link href="/maintenance?new=1">
                  <Plus /> New job
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <KpiCard label="Open jobs" value={kpis.open} icon={ClipboardList} tone="orange" />
        <KpiCard label="In progress" value={kpis.inProgress} icon={Wrench} tone="purple" />
        <KpiCard label="Urgent" value={kpis.urgent} icon={Zap} tone="red" />
        {isMaintenance ? (
          <KpiCard
            label="Done this month"
            value={kpis.doneThisMonth}
            icon={CheckCircle2}
            tone="green"
          />
        ) : (
          <KpiCard label="To invoice" value={kpis.toInvoice} icon={FilePlus2} tone="teal" />
        )}
      </div>

      {/* Search and filters. In table view from md the table brings its own toolbar. */}
      <div
        className={cn(
          "sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 -mx-4 mb-3 flex items-center gap-2 bg-background/95 px-4 py-2 backdrop-blur md:static md:mx-0 md:mb-4 md:flex-wrap md:bg-transparent md:p-0 md:backdrop-blur-none",
          tableView && "md:hidden",
        )}
      >
        <div className="relative flex-1 md:max-w-sm md:min-w-56">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            inputMode="search"
            enterKeyHint="search"
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            placeholder="Search by job, title or unit"
            aria-label="Search jobs"
            className="rounded-full pl-9 md:rounded-xl"
          />
        </div>
        <Button
          variant="outline"
          size="icon"
          className="relative md:hidden"
          aria-label={`Filters${filterCount ? `, ${filterCount} active` : ""}`}
          onClick={() => setFiltersOpen(true)}
        >
          <SlidersHorizontal />
          {filterCount > 0 && (
            <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-navy-900">
              {filterCount}
            </span>
          )}
        </Button>
        <div className="hidden items-center gap-2 md:flex">
          <FilterSelects idPrefix="desktop-job" controls={controls} />
        </div>
      </div>

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="bottom" className="md:hidden">
          <div className="px-5 pb-3">
            <SheetTitle className="text-lg font-semibold">Filters</SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Narrow down the jobs on every status tab.
            </SheetDescription>
          </div>
          <div className="space-y-4 overflow-y-auto px-5 pb-2">
            <FilterSelects idPrefix="sheet-job" controls={controls} labelled />
          </div>
          <div className="flex gap-3 px-5 py-4">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => setFilters({ ...NO_FILTERS, search: filters.search })}
            >
              Clear
            </Button>
            <Button className="flex-1" onClick={() => setFiltersOpen(false)}>
              Show {visible.length} {visible.length === 1 ? "job" : "jobs"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Phones: status tabs over a card list. */}
      <div className="md:hidden">
        {isLoading ? (
          <CardListSkeleton />
        ) : isError ? (
          <EmptyState
            icon={TriangleAlert}
            tone="red"
            title="Could not load jobs"
            description="Check your connection and try again."
            action={
              <Button variant="outline" onClick={() => void refetch()}>
                Try again
              </Button>
            }
          />
        ) : (
          <>
            <StatusTabs value={activeTab} onChange={setTab} counts={counts} />
            <div
              role="tabpanel"
              id="jobs-tabpanel"
              aria-labelledby={`jobs-tab-${activeTab}`}
              className="mt-3"
            >
              <JobList
                key={`${activeTab}-${JSON.stringify(filters)}`}
                jobs={groups[activeTab]}
                emptyTitle={`No ${activeGroup.label.toLowerCase()} jobs`}
                emptyDescription={
                  jobs.length > 0 && visible.length === 0
                    ? "No job matches the search or filters."
                    : "Jobs show up here as they move along."
                }
              />
            </div>
          </>
        )}
      </div>

      {/* Tablet and desktop: board or table. */}
      <div className="hidden md:block">
        {tableView ? (
          <JobsTable
            jobs={jobs}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => void refetch()}
          />
        ) : isLoading ? (
          <CardListSkeleton rows={3} />
        ) : (
          <Board groups={groups} />
        )}
      </div>

      {canCreate && (
        <JobFormDialog
          open={params.get("new") === "1"}
          onClose={() => router.replace("/maintenance", { scroll: false })}
          onCreated={(job) => router.push(`/maintenance/${job.id}`)}
        />
      )}
      {canCreate && <Fab label="New job" icon={Plus} href="/maintenance?new=1" />}
    </PullToRefresh>
  );
}

/** The `?new=1` parameter opens the create dialog, so the content sits inside Suspense. */
export function MaintenanceView() {
  return (
    <Suspense fallback={null}>
      <MaintenanceContent />
    </Suspense>
  );
}
