"use client";

import { Toaster } from "sonner";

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
      offset={{ top: "calc(4rem + env(safe-area-inset-top))" }}
      mobileOffset={{ top: "calc(4rem + env(safe-area-inset-top))", left: 16, right: 16 }}
      toastOptions={{ unstyled: true }}
      className="app-toaster print:hidden"
      style={{ "--width": "420px" } as React.CSSProperties}
    />
  );
}
