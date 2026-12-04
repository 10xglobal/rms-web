import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { IconTile } from "@/components/common/icon-tile";
import type { Tone } from "@/components/ui/tones";
import { cn } from "@/lib/utils";

export interface PortalRowProps {
  icon: LucideIcon;
  tone?: Tone;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  href?: string;
  onClick?: () => void;
  className?: string;
}

const ROW =
  "flex min-h-16 w-full items-center gap-3 rounded-2xl border bg-card p-3 text-left shadow-soft outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40 active:bg-muted";

/** One card in a list: coloured icon tile, two lines of text and something at the right. */
export function PortalRow({
  icon,
  tone = "blue",
  title,
  subtitle,
  trailing,
  href,
  onClick,
  className,
}: PortalRowProps) {
  const inner = (
    <>
      <IconTile icon={icon} tone={tone} variant="soft" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-navy-800">{title}</span>
        {subtitle && (
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{subtitle}</span>
        )}
      </span>
      {trailing && <span className="shrink-0 text-right">{trailing}</span>}
      {(href || onClick) && (
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
    </>
  );
  if (href) {
    return (
      <Link href={href} className={cn(ROW, "hover:bg-muted/60", className)}>
        {inner}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cn(ROW, "hover:bg-muted/60", className)}>
        {inner}
      </button>
    );
  }
  return <div className={cn(ROW, className)}>{inner}</div>;
}

/** A titled group of rows. */
export function PortalSection({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className}>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-navy-800">{title}</h2>
        {action}
      </div>
      <div className="space-y-2">{children}</div>
    </section>
  );
}
