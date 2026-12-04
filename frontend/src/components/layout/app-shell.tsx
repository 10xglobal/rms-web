"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { EmptyState } from "@/components/common/empty-state";
import { PageSkeleton } from "@/components/common/skeletons";
import { canAccessPath, useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { BottomTabBar } from "./bottom-tab-bar";
import { MoreSheet } from "./more-sheet";
import { DesktopSidebar } from "./sidebar";
import { Topbar } from "./topbar";

const COLLAPSE_KEY = "rms.sidebar.collapsed";

export function AppShell({ children }: { children: ReactNode }) {
  const { user, status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const queryClient = useQueryClient();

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

  // Close the More sheet after any navigation.
  useEffect(() => {
    setMoreOpen(false);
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
      <div className="p-4 md:p-6">
        <PageSkeleton />
      </div>
    );
  }

  const allowed = canAccessPath(user.role, pathname);

  return (
    <div className="min-h-dvh">
      <DesktopSidebar role={user.role} collapsed={collapsed} />
      <div
        className={cn(
          "transition-[padding] duration-200 print:pl-0",
          collapsed ? "lg:pl-[76px]" : "lg:pl-64",
        )}
      >
        <Topbar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
        <PullToRefresh onRefresh={() => queryClient.refetchQueries({ type: "active" })}>
          {/* Bottom padding keeps content clear of the fixed tab bar on phones and tablets. */}
          <main className="mx-auto max-w-[1400px] p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:p-6 md:pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-6 print:max-w-none print:p-0">
            {allowed ? (
              children
            ) : (
              <EmptyState
                as="h1"
                icon={ShieldOff}
                tone="red"
                title="You do not have access to this page"
                description="Your role cannot open this area. Contact a Super Admin if you need access."
                action={
                  <Button onClick={() => router.push("/dashboard")}>Back to dashboard</Button>
                }
              />
            )}
          </main>
        </PullToRefresh>
      </div>
      <BottomTabBar role={user.role} moreOpen={moreOpen} onMore={() => setMoreOpen(true)} />
      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} />
    </div>
  );
}
