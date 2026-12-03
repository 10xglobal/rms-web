"use client";

import { Toaster } from "sonner";

/** Below the top bar and safe area. Full-screen wizards raise `--toast-top` to sit below their header. */
const TOP = "var(--toast-top, calc(4rem + env(safe-area-inset-top)))";

/**
 * Global toast host. Cards are rendered by `@/lib/toast`, so sonner only handles placement,
 * stacking (three at most), timing and swipe to dismiss.
 */
export function AppToaster() {
  return (
    <Toaster
      position="top-center"
      visibleToasts={3}
      swipeDirections={["top", "left", "right"]}
      offset={{ top: TOP }}
      mobileOffset={{ top: TOP, left: 16, right: 16 }}
      toastOptions={{ unstyled: true }}
      className="app-toaster print:hidden"
      style={{ "--width": "420px" } as React.CSSProperties}
    />
  );
}
