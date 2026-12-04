"use client";

import { Fragment, useId, useState, type ReactNode } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type Cell,
  type ColumnFiltersState,
  type Row,
  type RowData,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Search,
  SearchX,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { NativeSelect } from "@/components/ui/native-select";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { EmptyState } from "./empty-state";
import { CardListSkeleton, TableSkeleton } from "./skeletons";

declare module "@tanstack/react-table" {
  // The generics must match the library declaration even though this extension does not use them.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /**
     * Where the column goes in the mobile card (below md:). Without it the first column is the
     * title, a column with id "status" sits at the top right and the rest are label and value pairs.
     */
    card?: "title" | "subtitle" | "trailing" | "detail" | "hide";
    /** Label for the card when the column header is not a plain string. */
    cardLabel?: string;
  }
}

export interface DataTableFilter {
  /** Column id the filter applies to. The column value is compared for equality. */
  columnId: string;
  label: string;
  options: { label: string; value: string }[];
}

export interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[];
  data: TData[];
  isLoading?: boolean;
  /** The query failed: shows an error state with a retry button instead of the empty message. */
  isError?: boolean;
  onRetry?: () => void;
  searchPlaceholder?: string;
  filters?: DataTableFilter[];
  /** Extra buttons shown at the right of the toolbar. */
  toolbarActions?: ReactNode;
  pageSizeOptions?: number[];
  emptyTitle?: string;
  emptyDescription?: string;
  onRowClick?: (row: TData) => void;
  /** Replaces the automatic mobile card (below md:) for a row. */
  renderCard?: (row: TData) => ReactNode;
  className?: string;
}

type CardRole = NonNullable<NonNullable<ColumnDef<unknown>["meta"]>["card"]>;

function cardRole<TData>(cell: Cell<TData, unknown>, firstId: string): CardRole {
  const explicit = cell.column.columnDef.meta?.card;
  if (explicit) return explicit;
  if (cell.column.id === firstId) return "title";
  if (cell.column.id === "status") return "trailing";
  return "detail";
}

function columnLabel<TData>(cell: Cell<TData, unknown>): string {
  const { header, meta } = cell.column.columnDef;
  return meta?.cardLabel ?? (typeof header === "string" ? header : cell.column.id);
}

/** The default mobile representation of a row: title, optional subtitle, status and detail pairs. */
function RowCard<TData>({ row, onClick }: { row: Row<TData>; onClick?: () => void }) {
  const titleId = useId();
  const cells = row.getAllCells();
  const firstId =
    cells.find((c) => c.column.columnDef.meta?.card === "title")?.column.id ??
    cells[0]?.column.id ??
    "";
  const byRole = (role: CardRole) => cells.filter((c) => cardRole(c, firstId) === role);
  const render = (cell: Cell<TData, unknown>) => (
    <Fragment key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</Fragment>
  );
  const subtitle = byRole("subtitle");
  const trailing = byRole("trailing");
  const details = byRole("detail");

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p id={titleId} className="truncate text-base">
            {byRole("title").map(render)}
          </p>
          {subtitle.length > 0 && (
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle.map(render)}</p>
          )}
        </div>
        {trailing.length > 0 && <div className="shrink-0">{trailing.map(render)}</div>}
        {onClick && <ChevronRight className="mt-0.5 size-5 shrink-0 text-muted-foreground" />}
      </div>
      {details.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t pt-3">
          {details.map((cell) => (
            <div key={cell.id} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{columnLabel(cell)}</dt>
              <dd className="text-sm break-words">{render(cell)}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );

  const classes = "block w-full rounded-2xl border bg-card p-4 text-left shadow-soft";
  if (!onClick) return <div className={classes}>{body}</div>;
  // A stretched button covers the card, so links inside the card stay separate controls.
  return (
    <div
      className={cn(
        classes,
        "relative transition-colors active:bg-muted [&_a]:relative [&_a]:z-10 [&_button:not([data-card-hit])]:relative [&_button:not([data-card-hit])]:z-10",
      )}
    >
      {body}
      <button
        type="button"
        data-card-hit=""
        onClick={onClick}
        aria-labelledby={titleId}
        className="absolute inset-0 cursor-pointer rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
      />
    </div>
  );
}

/**
 * Client side data grid: global search, per column dropdown filters, sortable
 * headers, column visibility toggle and pagination. Columns marked with
 * `enableHiding: false` cannot be toggled off.
 */
export function DataTable<TData>({
  columns,
  data,
  isLoading = false,
  isError = false,
  onRetry,
  searchPlaceholder = "Search...",
  filters = [],
  toolbarActions,
  pageSizeOptions = [10, 20, 50],
  emptyTitle = "No results",
  emptyDescription = "Try changing the search or filters.",
  onRowClick,
  renderCard,
  className,
}: DataTableProps<TData>) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});

  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnFilters, globalFilter, columnVisibility },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    onColumnVisibilityChange: setColumnVisibility,
    defaultColumn: { filterFn: "equalsString" },
    initialState: { pagination: { pageSize: pageSizeOptions[0] } },
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const { pageIndex, pageSize } = table.getState().pagination;
  const total = table.getFilteredRowModel().rows.length;
  const from = total === 0 ? 0 : pageIndex * pageSize + 1;
  const to = Math.min(total, (pageIndex + 1) * pageSize);
  const rows = table.getRowModel().rows;

  const sortableColumns = table
    .getAllColumns()
    .filter((c) => c.getCanSort() && typeof c.columnDef.header === "string");
  const sortValue = sorting[0] ? `${sorting[0].id}:${sorting[0].desc ? "desc" : "asc"}` : "";
  const activeFilterCount = columnFilters.length + (sorting.length > 0 ? 1 : 0);

  function clearFilters() {
    setColumnFilters([]);
    setSorting([]);
  }

  const filterSelect = (idPrefix: string, filter: DataTableFilter, className?: string) => (
    <NativeSelect
      key={filter.columnId}
      id={`${idPrefix}-${filter.columnId}`}
      aria-label={filter.label}
      className={className}
      value={(table.getColumn(filter.columnId)?.getFilterValue() as string | undefined) ?? ""}
      onChange={(e) =>
        table.getColumn(filter.columnId)?.setFilterValue(e.target.value || undefined)
      }
    >
      <option value="">{filter.label}: All</option>
      {filter.options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </NativeSelect>
  );

  return (
    // On phones the table is a plain list of cards on the page background. The card chrome
    // returns from md: where the real table shows.
    <div
      className={cn(
        "md:overflow-hidden md:rounded-2xl md:border md:bg-card md:text-card-foreground md:shadow-soft",
        className,
      )}
    >
      <div className="flex flex-col gap-3 pb-3 md:border-b md:p-4 lg:flex-row lg:items-center">
        {/* Search sticks under the top bar on phones so it is always in reach. */}
        <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 -mx-4 flex items-center gap-2 bg-background/95 px-4 py-2 backdrop-blur md:static md:z-auto md:mx-0 md:max-w-sm md:flex-1 md:bg-transparent md:p-0 md:backdrop-blur-none">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label="Search"
              className="rounded-full pl-9 md:rounded-xl"
            />
          </div>
          {(filters.length > 0 || sortableColumns.length > 0) && (
            <Button
              variant="outline"
              size="icon"
              className="relative md:hidden"
              aria-label={`Filters${activeFilterCount ? `, ${activeFilterCount} active` : ""}`}
              onClick={() => setFiltersOpen(true)}
            >
              <SlidersHorizontal />
              {activeFilterCount > 0 && (
                <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-navy-900">
                  {activeFilterCount}
                </span>
              )}
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <div className="hidden flex-wrap items-center gap-2 md:flex">
            {filters.map((filter) => filterSelect("desktop-filter", filter, "min-w-36"))}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <Columns3 /> Columns
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>Toggle columns</DropdownMenuLabel>
                {table
                  .getAllColumns()
                  .filter((column) => column.getCanHide())
                  .map((column) => (
                    <DropdownMenuCheckboxItem
                      key={column.id}
                      checked={column.getIsVisible()}
                      onCheckedChange={(value) => column.toggleVisibility(value)}
                      onSelect={(e) => e.preventDefault()}
                    >
                      {typeof column.columnDef.header === "string"
                        ? column.columnDef.header
                        : column.id}
                    </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {toolbarActions}
        </div>
      </div>

      {/* Filters and sorting live in a bottom sheet on phones. */}
      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="bottom" className="md:hidden">
          <div className="px-5 pb-3">
            <SheetTitle className="text-lg font-semibold">Filters</SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Narrow down and order the list.
            </SheetDescription>
          </div>
          <div className="space-y-4 overflow-y-auto px-5 pb-2">
            {filters.map((filter) => (
              <div key={filter.columnId} className="space-y-1.5">
                <Label htmlFor={`sheet-filter-${filter.columnId}`}>{filter.label}</Label>
                {filterSelect("sheet-filter", filter)}
              </div>
            ))}
            {sortableColumns.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="sheet-sort">Sort by</Label>
                <NativeSelect
                  id="sheet-sort"
                  value={sortValue}
                  onChange={(e) => {
                    const [id, dir] = e.target.value.split(":");
                    setSorting(id ? [{ id, desc: dir === "desc" }] : []);
                  }}
                >
                  <option value="">Default order</option>
                  {sortableColumns.flatMap((column) => [
                    <option key={`${column.id}:asc`} value={`${column.id}:asc`}>
                      {String(column.columnDef.header)} (A to Z, low to high)
                    </option>,
                    <option key={`${column.id}:desc`} value={`${column.id}:desc`}>
                      {String(column.columnDef.header)} (Z to A, high to low)
                    </option>,
                  ])}
                </NativeSelect>
              </div>
            )}
          </div>
          <div className="flex gap-3 px-5 pt-4 pb-2 *:flex-1">
            <Button variant="outline" onClick={clearFilters} disabled={activeFilterCount === 0}>
              Clear all
            </Button>
            <Button onClick={() => setFiltersOpen(false)}>Show {total} results</Button>
          </div>
        </SheetContent>
      </Sheet>

      {isLoading ? (
        <>
          <div className="md:hidden">
            <CardListSkeleton />
          </div>
          <div className="hidden md:block">
            <TableSkeleton columns={Math.max(3, columns.length)} />
          </div>
        </>
      ) : isError ? (
        <div className="rounded-2xl border bg-card md:rounded-none md:border-0">
          <EmptyState
            icon={TriangleAlert}
            tone="red"
            title="Could not load this list"
            description="Check your connection and try again."
            action={
              onRetry && (
                <Button variant="outline" onClick={onRetry}>
                  Try again
                </Button>
              )
            }
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border bg-card md:rounded-none md:border-0">
          <EmptyState icon={SearchX} title={emptyTitle} description={emptyDescription} />
        </div>
      ) : (
        <>
          {/* Card list below md:. */}
          <ul className="space-y-3 md:hidden">
            {rows.map((row) => (
              <li key={row.id}>
                {renderCard ? (
                  renderCard(row.original)
                ) : (
                  <RowCard
                    row={row}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  />
                )}
              </li>
            ))}
          </ul>
          {/* Table from md:. */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((group) => (
                  <TableRow key={group.id} className="hover:bg-transparent">
                    {group.headers.map((header) => {
                      const sorted = header.column.getIsSorted();
                      const canSort = header.column.getCanSort();
                      return (
                        <TableHead
                          key={header.id}
                          aria-sort={
                            sorted === "asc"
                              ? "ascending"
                              : sorted === "desc"
                                ? "descending"
                                : undefined
                          }
                        >
                          {header.isPlaceholder ? null : canSort ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex min-h-11 items-center gap-1.5 uppercase hover:text-foreground lg:min-h-0"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {sorted === "asc" ? (
                                <ArrowUp className="size-3.5" />
                              ) : sorted === "desc" ? (
                                <ArrowDown className="size-3.5" />
                              ) : (
                                <ArrowUpDown className="size-3.5 opacity-50" />
                              )}
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </TableHead>
                      );
                    })}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                    className={cn(onRowClick && "cursor-pointer")}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <div className="flex flex-col items-center gap-2 pt-4 text-sm text-muted-foreground md:flex-row md:justify-between md:gap-3 md:border-t md:p-4">
        <p className="tabular">
          Showing {from} to {to} of {total}
        </p>
        <div className="flex items-center justify-center gap-3">
          <label className="hidden items-center gap-2 md:flex">
            Rows
            <NativeSelect
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => table.setPageSize(Number(e.target.value))}
              className="w-20"
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </NativeSelect>
          </label>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Previous page"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
            >
              <ChevronLeft />
            </Button>
            <span className="tabular px-2">
              {table.getPageCount() === 0 ? 0 : pageIndex + 1} / {table.getPageCount()}
            </span>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Next page"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
