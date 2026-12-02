"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ChevronLeft, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findNavTrail } from "@/lib/auth";
import { Breadcrumbs } from "./breadcrumbs";
import { Logo } from "./logo";
import { UserMenu } from "./user-menu";

function NotificationsLink({ className }: { className?: string }) {
  return (
    <Button variant="ghost" size="icon" asChild className={className}>
      <Link href="/notifications" aria-label="Notifications, 3 unread">
        <Bell />
        <span className="absolute top-2.5 right-2.5 size-2 rounded-full bg-danger ring-2 ring-white" />
      </Link>
    </Button>
  );
}

/** Compact phone and tablet bar: title (or back button), notifications and avatar. */
function MobileTopbar() {
  const pathname = usePathname();
  const router = useRouter();
  const trail = findNavTrail(pathname);
  const current = trail[trail.length - 1];
  const isHome = pathname === "/dashboard";
  // A page deeper than its menu entry is a detail screen, so offer a way back.
  const isDetail = !!current?.href && pathname !== current.href;

  return (
    <header className="sticky top-0 z-30 border-b bg-card/95 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden print:hidden">
      <div className="flex h-14 items-center gap-1 px-2 pl-4">
        {isDetail && (
          <Button
            variant="ghost"
            size="icon"
            className="-ml-3"
            onClick={() => router.back()}
            aria-label="Back"
          >
            <ChevronLeft className="size-6" />
          </Button>
        )}
        {isHome || !current ? (
          <Logo className="min-w-0 flex-1" />
        ) : (
          <p className="min-w-0 flex-1 truncate text-lg font-bold text-navy-800">{current.label}</p>
        )}
        <NotificationsLink className="relative" />
        <UserMenu />
      </div>
    </header>
  );
}

function DesktopTopbar({
  collapsed,
  onToggleCollapsed,
}: {
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  return (
    <header className="sticky top-0 z-20 hidden border-b bg-card/90 backdrop-blur lg:block print:hidden">
      <div className="flex h-16 items-center gap-3 px-6">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </Button>
        <div className="min-w-0 flex-1">
          <Breadcrumbs />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative w-56 xl:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search units, tenants, invoices"
              aria-label="Global search"
              className="border-transparent bg-muted pl-9"
            />
          </div>
          <NotificationsLink className="relative" />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}

export function Topbar({
  collapsed,
  onToggleCollapsed,
}: {
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  return (
    <>
      <MobileTopbar />
      <DesktopTopbar collapsed={collapsed} onToggleCollapsed={onToggleCollapsed} />
    </>
  );
}
