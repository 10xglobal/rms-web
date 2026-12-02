"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { navForRole, type NavItem } from "@/lib/auth";
import type { Role } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

function isActive(pathname: string, href?: string): boolean {
  return !!href && (pathname === href || pathname.startsWith(`${href}/`));
}

const ROW =
  "group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-amber-500";

function NavLink({
  item,
  collapsed,
  nested = false,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  nested?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const active = isActive(pathname, item.href);
  const Icon = item.icon;

  const link = (
    <Link
      href={item.href ?? "#"}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        ROW,
        nested && "py-2 pl-11 text-[13px]",
        active
          ? "bg-white/10 text-white"
          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-white",
      )}
    >
      {active && !nested && (
        <span className="absolute top-2 bottom-2 left-0 w-1 rounded-r-full bg-amber-500" />
      )}
      {!nested && <Icon className={cn("size-5 shrink-0", active && "text-amber-500")} />}
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  );

  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}

function NavGroup({
  item,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const children = item.children ?? [];
  const childActive = children.some((c) => isActive(pathname, c.href));
  const [open, setOpen] = useState(childActive);
  const Icon = item.icon;

  if (collapsed) {
    // In the icon rail a group links to its first page.
    const first = children[0];
    return <NavLink item={{ ...item, href: first?.href }} collapsed onNavigate={onNavigate} />;
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open || childActive}
        className={cn(
          ROW,
          childActive
            ? "text-white"
            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-white",
        )}
      >
        <Icon className={cn("size-5 shrink-0", childActive && "text-amber-500")} />
        <span className="flex-1 truncate text-left">{item.label}</span>
        <ChevronDown
          className={cn("size-4 transition-transform", (open || childActive) && "rotate-180")}
        />
      </button>
      {(open || childActive) && (
        <div className="mt-0.5 space-y-0.5">
          {children.map((child) => (
            <NavLink
              key={child.label}
              item={child}
              collapsed={false}
              nested
              onNavigate={onNavigate}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function SidebarContent({
  role,
  collapsed = false,
  onNavigate,
}: {
  role: Role;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const items = navForRole(role);
  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-sidebar-border",
          collapsed ? "justify-center" : "px-5",
        )}
      >
        <Logo theme="light" showText={!collapsed} />
      </div>
      <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {items.map((item) =>
          item.children ? (
            <NavGroup key={item.label} item={item} collapsed={collapsed} onNavigate={onNavigate} />
          ) : (
            <NavLink key={item.label} item={item} collapsed={collapsed} onNavigate={onNavigate} />
          ),
        )}
      </nav>
      {!collapsed && (
        <p className="border-t border-sidebar-border px-5 py-4 text-xs text-sidebar-muted">
          Rental Management System
        </p>
      )}
    </div>
  );
}

export function DesktopSidebar({ role, collapsed }: { role: Role; collapsed: boolean }) {
  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-30 hidden transition-[width] duration-200 lg:block print:hidden",
        collapsed ? "w-[76px]" : "w-64",
      )}
    >
      <SidebarContent role={role} collapsed={collapsed} />
    </aside>
  );
}
