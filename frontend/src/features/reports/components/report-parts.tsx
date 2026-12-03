"use client";

import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** Row of headline figures under a report title. Two columns on phones, four from lg. */
export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4", className)}>
      {children}
    </div>
  );
}

export function ReportSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-56 rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

export interface ReportColumn<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  align?: "right";
  /** Shown as the bold heading of the card on phones. Exactly one column should set it. */
  primary?: boolean;
  /** Shown beside the primary value on the card, for example the amount. */
  trailing?: boolean;
  /** Leave the column out of the phone card. */
  hideOnCard?: boolean;
}

/**
 * Report rows as stacked cards on phones and a table from md. Cards show the primary and
 * trailing columns on the first line and the other columns as label and value pairs.
 */
export function ReportTable<T>({
  columns,
  rows,
  rowKey,
  footer,
  empty = "Nothing to show for these filters.",
}: {
  columns: ReportColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  footer?: ReactNode;
  empty?: string;
}) {
  if (rows.length === 0) {
    return <p className="px-2 py-8 text-center text-sm text-muted-foreground">{empty}</p>;
  }
  const primary = columns.find((c) => c.primary) ?? columns[0];
  const trailing = columns.find((c) => c.trailing);
  const rest = columns.filter((c) => c !== primary && c !== trailing && !c.hideOnCard);
  return (
    <>
      <ul className="space-y-2 md:hidden">
        {rows.map((row) => (
          <li key={rowKey(row)} className="rounded-xl border bg-card p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 text-sm font-semibold">{primary.cell(row)}</div>
              {trailing && (
                <div className="shrink-0 text-sm font-semibold">{trailing.cell(row)}</div>
              )}
            </div>
            {rest.length > 0 && (
              <dl className="mt-2 space-y-1">
                {rest.map((c) => (
                  <div key={c.key} className="flex justify-between gap-3 text-xs">
                    <dt className="text-muted-foreground">{c.header}</dt>
                    <dd className="min-w-0 text-right">{c.cell(row)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
        {footer && <li className="rounded-xl bg-muted p-3 text-sm font-semibold">{footer}</li>}
      </ul>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((c) => (
                <TableHead key={c.key} className={cn(c.align === "right" && "text-right")}>
                  {c.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={rowKey(row)}>
                {columns.map((c) => (
                  <TableCell key={c.key} className={cn(c.align === "right" && "text-right")}>
                    {c.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {footer && (
          <div className="mt-2 rounded-xl bg-muted p-3 text-sm font-semibold">{footer}</div>
        )}
      </div>
    </>
  );
}

export function ReportCard({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("p-4 md:p-5", className)}>
      <h2 className="text-base font-semibold text-navy-800">{title}</h2>
      {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}
