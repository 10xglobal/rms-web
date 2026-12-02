import type { ReactNode } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/common/empty-state";
import type { Tone } from "@/components/ui/tones";

export interface ListCardProps {
  title: string;
  description?: string;
  viewAllHref?: string;
  /** Extra controls under the header, such as tabs. */
  toolbar?: ReactNode;
  isEmpty: boolean;
  emptyIcon: LucideIcon;
  emptyTone?: Tone;
  emptyTitle: string;
  emptyDescription?: string;
  children: ReactNode;
  className?: string;
}

/** Card with a title, a "View all" link and an empty state, shared by the dashboard lists. */
export function ListCard({
  title,
  description,
  viewAllHref,
  toolbar,
  isEmpty,
  emptyIcon,
  emptyTone = "green",
  emptyTitle,
  emptyDescription,
  children,
  className,
}: ListCardProps) {
  return (
    <Card className={className}>
      <CardHeader>
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {viewAllHref && (
          <Link
            href={viewAllHref}
            className="-my-3 -mr-2 inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-semibold text-info hover:underline"
          >
            View all
          </Link>
        )}
      </CardHeader>
      {toolbar && <div className="px-5 pt-4">{toolbar}</div>}
      <CardContent className="pt-4">
        {isEmpty ? (
          <EmptyState
            icon={emptyIcon}
            tone={emptyTone}
            title={emptyTitle}
            description={emptyDescription}
            className="py-8"
          />
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

/** One row in a dashboard list: tile, two lines of text and a trailing slot. */
export function ListRow({
  tile,
  title,
  subtitle,
  trailing,
}: {
  tile: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      {tile}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{title}</p>
        {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      {trailing && <div className="shrink-0 text-right">{trailing}</div>}
    </li>
  );
}
