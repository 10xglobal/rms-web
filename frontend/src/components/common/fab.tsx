import type { ReactNode } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Floating circular action button for the primary create action of a screen. Sits above the
 * bottom tab bar, bottom right, in thumb reach. Phones and tablets only (hidden from lg:).
 */
export function Fab({
  href,
  icon: Icon,
  label,
  onClick,
  className,
}: {
  label: string;
  icon: LucideIcon;
  href?: string;
  onClick?: () => void;
  className?: string;
}) {
  const classes = cn(
    "fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 flex size-14 items-center justify-center rounded-full bg-info text-white shadow-pop transition-transform outline-none active:scale-95 focus-visible:ring-[3px] focus-visible:ring-ring/40 lg:hidden print:hidden",
    className,
  );
  if (href) {
    return (
      <Link href={href} aria-label={label} className={classes}>
        <Icon className="size-6" />
      </Link>
    );
  }
  return (
    <button type="button" aria-label={label} onClick={onClick} className={classes}>
      <Icon className="size-6" />
    </button>
  );
}

/**
 * Sticky bar for the main actions of a form or detail screen. Pinned above the tab bar on
 * phones, and flows inline from lg: up.
 */
export function StickyActionBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 -mx-4 flex gap-3 border-t bg-card/95 px-4 py-3 backdrop-blur *:flex-1 lg:static lg:mx-0 lg:justify-end lg:border-0 lg:bg-transparent lg:px-0 lg:*:flex-none print:hidden",
        className,
      )}
    >
      {children}
    </div>
  );
}
