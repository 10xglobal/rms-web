"use client";

import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { USE_MOCKS } from "@/lib/api";
import { AuthProvider } from "@/lib/auth";

/** Starts the MSW worker before any request is made, so the first page load already has a mock backend. */
function useMockBackend(): boolean {
  const [ready, setReady] = useState(!USE_MOCKS);
  useEffect(() => {
    if (!USE_MOCKS) return;
    let cancelled = false;
    void import("@/mocks/browser")
      .then((mod) => mod.startMockWorker())
      .then(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return ready;
}

export function Providers({ children }: { children: ReactNode }) {
  const mocksReady = useMockBackend();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      {mocksReady ? (
        <AuthProvider>
          <TooltipProvider delayDuration={150}>{children}</TooltipProvider>
          <Toaster position="top-right" richColors closeButton className="print:hidden" />
        </AuthProvider>
      ) : null}
    </QueryClientProvider>
  );
}
