"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Keeps the active tab in the `?tab=` query parameter so a tab can be linked to and survives a
 * refresh. Unknown values fall back to the first tab. The component using it must sit inside a
 * Suspense boundary.
 */
export function useTabParam(tabs: readonly string[]): [string, (tab: string) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const requested = params.get("tab");
  const active = requested && tabs.includes(requested) ? requested : tabs[0];

  const setTab = useCallback(
    (tab: string) => {
      const next = new URLSearchParams(params.toString());
      next.set("tab", tab);
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );

  return [active, setTab];
}
