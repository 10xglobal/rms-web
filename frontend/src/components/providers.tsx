"use client";

import { useEffect, useState, type ReactNode } from "react";
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppToaster } from "@/components/common/app-toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError, USE_MOCKS, errorMessage } from "@/lib/api";
import { AuthProvider } from "@/lib/auth";
import { toast } from "@/lib/toast";

let lastLoadErrorAt = 0;

/** Safety net for screens without their own error state: one toast per burst of failed loads. */
function notifyLoadError(error: unknown, hasData: boolean) {
  const now = Date.now();
  if (hasData || (error instanceof ApiError && error.status === 401)) return;
  if (now - lastLoadErrorAt < 5000) return;
  lastLoadErrorAt = now;
  toast.error("Could not load data", errorMessage(error));
}

/** Starts the MSW worker before any request is made, so the first page load already has a mock backend. */
function useMockBackend(): boolean {
  const [ready, setReady] = useState(!USE_MOCKS);
  useEffect(() => {
    // The env check is inlined (not the USE_MOCKS constant) so the bundler drops the whole
    // branch, and the MSW chunk with it, when NEXT_PUBLIC_USE_MOCKS=false.
    if (process.env.NEXT_PUBLIC_USE_MOCKS === "false") return;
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
        queryCache: new QueryCache({
          onError: (error, query) => notifyLoadError(error, query.state.data !== undefined),
        }),
        defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      {mocksReady ? (
        <AuthProvider>
          <TooltipProvider delayDuration={150}>{children}</TooltipProvider>
          <AppToaster />
        </AuthProvider>
      ) : null}
    </QueryClientProvider>
  );
}
