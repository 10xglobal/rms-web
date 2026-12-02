"use client";

import * as React from "react";
import { Progress as ProgressPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

type ProgressTone = "info" | "success" | "warning" | "danger" | "amber";

const INDICATOR: Record<ProgressTone, string> = {
  info: "bg-info",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  amber: "bg-amber-500",
};

export function Progress({
  className,
  value,
  tone = "info",
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & { tone?: ProgressTone }) {
  const pct = Math.min(100, Math.max(0, value ?? 0));
  return (
    <ProgressPrimitive.Root
      value={pct}
      className={cn("relative h-2 w-full overflow-hidden rounded-full bg-navy-100", className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        className={cn("h-full rounded-full transition-all", INDICATOR[tone])}
        style={{ width: `${pct}%` }}
      />
    </ProgressPrimitive.Root>
  );
}
