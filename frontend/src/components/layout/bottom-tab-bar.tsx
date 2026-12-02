"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { mobileTabsForRole, moreItemsForRole } from "@/lib/auth";
import type { Role } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const TAB =
  "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold outline-none transition-colors focus-visible:bg-muted";

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Phone and tablet navigation: Home, three role tabs and a More button that opens the sheet with
 * everything else. Hidden from lg: up where the sidebar takes over.
 */
export function BottomTabBar({
  role,
  moreOpen,
  onMore,
}: {
  role: Role;
  moreOpen: boolean;
  onMore: () => void;
}) {
  const pathname = usePathname();
  const tabs = mobileTabsForRole(role);
  const moreActive = moreItemsForRole(role).some(
    (item) => item.href && isActive(pathname, item.href),
  );

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden"
    >
      <div className="mx-auto flex h-16 max-w-xl items-stretch">
        {tabs.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(TAB, active ? "text-info" : "text-muted-foreground")}
            >
              {active && <span className="absolute top-0 h-0.5 w-8 rounded-b-full bg-info" />}
              <Icon className="size-6" strokeWidth={active ? 2.4 : 2} />
              {label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={onMore}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className={cn(TAB, moreActive || moreOpen ? "text-info" : "text-muted-foreground")}
        >
          {moreActive && <span className="absolute top-0 h-0.5 w-8 rounded-b-full bg-info" />}
          <Menu className="size-6" strokeWidth={moreActive ? 2.4 : 2} />
          More
        </button>
      </div>
    </nav>
  );
}
