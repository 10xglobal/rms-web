import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Styled native select. Reliable on mobile and keyboard friendly. */
export function NativeSelect({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <div className={cn("relative", className)}>
      <select
        className="h-11 w-full appearance-none rounded-xl border border-input bg-card py-0 pr-9 pl-3 text-base text-foreground shadow-xs outline-none focus-visible:border-info focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:opacity-50 lg:h-10 lg:text-sm"
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}
