"use client";

import { useEffect } from "react";
import { USE_MOCKS } from "@/lib/api";

export const SERVICE_WORKER_URL = "/sw.js";

/**
 * Registers the service worker (offline page, installability). With mocks on, MSW registers the
 * same file itself, so this only needs to run in production builds or when mocks are off in dev.
 */
export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (USE_MOCKS || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker
      .register(SERVICE_WORKER_URL, { scope: "/", updateViaCache: "none" })
      .catch(() => {
        // Installability is an enhancement, the app works without it.
      });
  }, []);
  return null;
}
