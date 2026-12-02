"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { EmptyState } from "@/components/common/empty-state";
import { PageSkeleton } from "@/components/common/skeletons";
import { canAccessPath, useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { DesktopSidebar, SidebarContent } from "./sidebar";
import { Topbar } from "./topbar";

const COLLAPSE_KEY = "rms.sidebar.collapsed";

export function AppShell({ children }: { children: ReactNode }) {
  const { user, status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      // Storage unavailable, keep the default.
    }
  }, []);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  // Close the drawer after any navigation.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, prev ? "0" : "1");
      } catch {
        // Ignore storage errors.
      }
      return !prev;
    });
  }

  if (status !== "authenticated" || !user) {
    return (
      <div className="p-6">
        <PageSkeleton />
      </div>
    );
  }

  const allowed = canAccessPath(user.role, pathname);

  return (
    <div className="min-h-screen">
      <DesktopSidebar role={user.role} collapsed={collapsed} />
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="border-0 bg-sidebar p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Main navigation menu</SheetDescription>
          <SidebarContent role={user.role} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div
        className={cn("transition-[padding] duration-200", collapsed ? "lg:pl-[76px]" : "lg:pl-64")}
      >
        <Topbar
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          onOpenMobileNav={() => setMobileOpen(true)}
        />
        <main className="mx-auto max-w-[1400px] p-4 sm:p-6">
          {allowed ? (
            children
          ) : (
            <EmptyState
              icon={ShieldOff}
              tone="red"
              title="You do not have access to this page"
              description="Your role cannot open this area. Contact a Super Admin if you need access."
              action={<Button onClick={() => router.push("/dashboard")}>Back to dashboard</Button>}
            />
          )}
        </main>
      </div>
    </div>
  );
}
