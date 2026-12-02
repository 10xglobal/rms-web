"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Text input for LKR amounts. Shows the "Rs." prefix and opens the decimal keypad on phones.
 * The value stays a string (for example "125000.50"), convert it with `parseMoneyToCents`.
 */
export const MoneyInput = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  function MoneyInput({ className, ...props }, ref) {
    return (
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
          Rs.
        </span>
        <Input
          ref={ref}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className={cn("tabular pl-11", className)}
          {...props}
        />
      </div>
    );
  },
);
