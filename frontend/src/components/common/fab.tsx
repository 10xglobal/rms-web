"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Fab height (3.5rem) plus the gap above the tab bar and some air, kept clear at the page end. */
const FAB_CLEARANCE = "h-[88px]";

/** True while the user is scrolling down, false when scrolling up or at the very top. */
function useScrollingDown(): boolean {
  const [down, setDown] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    function onScroll() {
      const y = window.scrollY;
      if (Math.abs(y - last) < 8) return;
      setDown(y > last && y > 48);
      last = y;
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return down;
}

/**
 * Floating action button for the primary create action of a screen. Sits above the bottom tab
 * bar, bottom right, in thumb reach. Phones and tablets only (hidden from lg:). It shows its
 * label and shrinks to the icon while scrolling down. It also renders an invisible spacer where
 * it is placed, so put it at the end of the page content: the page can then scroll far enough
 * for the last card or the pagination to clear the button.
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
  const compact = useScrollingDown();
  const classes = cn(
    "fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 flex h-14 items-center justify-center gap-2 rounded-full bg-info text-base font-semibold whitespace-nowrap text-white shadow-pop transition-[padding] duration-200 outline-none active:scale-95 focus-visible:ring-[3px] focus-visible:ring-ring/40 motion-reduce:transition-none lg:hidden print:hidden",
    compact ? "min-w-14 px-4" : "px-5",
    className,
  );
  const content = (
    <>
      <Icon className="size-6 shrink-0" />
      <span
        className={cn(
          "overflow-hidden transition-[max-width,opacity] duration-200 motion-reduce:transition-none",
          compact ? "max-w-0 opacity-0" : "max-w-40 opacity-100",
        )}
      >
        {label}
      </span>
    </>
  );
  return (
    <>
      <div aria-hidden="true" className={cn(FAB_CLEARANCE, "lg:hidden print:hidden")} />
      {href ? (
        <Link href={href} aria-label={label} className={classes}>
          {content}
        </Link>
      ) : (
        <button type="button" aria-label={label} onClick={onClick} className={classes}>
          {content}
        </button>
      )}
    </>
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
