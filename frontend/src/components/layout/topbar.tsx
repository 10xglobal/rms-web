"use client";

import Link from "next/link";
import { Bell, Menu, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Breadcrumbs } from "./breadcrumbs";
import { UserMenu } from "./user-menu";

export function Topbar({
  collapsed,
  onToggleCollapsed,
  onOpenMobileNav,
}: {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onOpenMobileNav: () => void;
}) {
  return (
    <header className="sticky top-0 z-20 border-b bg-card/90 backdrop-blur">
      <div className="flex h-16 items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={onOpenMobileNav}
          aria-label="Open menu"
        >
          <Menu />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="hidden lg:inline-flex"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </Button>

        <div className="hidden min-w-0 flex-1 md:block">
          <Breadcrumbs />
        </div>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <div className="relative hidden w-56 lg:block xl:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search units, tenants, invoices"
              aria-label="Global search"
              className="h-10 border-transparent bg-muted pl-9"
            />
          </div>
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Search">
            <Search />
          </Button>
          <Button variant="ghost" size="icon" asChild className="relative">
            <Link href="/notifications" aria-label="Notifications, 3 unread">
              <Bell />
              <span className="absolute top-2 right-2 size-2 rounded-full bg-danger ring-2 ring-white" />
            </Link>
          </Button>
          <UserMenu />
        </div>
      </div>
      <div className="border-t px-4 py-2 md:hidden">
        <Breadcrumbs />
      </div>
    </header>
  );
}
