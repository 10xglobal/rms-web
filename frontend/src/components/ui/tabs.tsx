"use client";

import * as React from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export const Tabs = TabsPrimitive.Root;

/**
 * Tab strip that scrolls sideways on phones so any number of tabs stays reachable. It bleeds to
 * the screen edges below md: and each trigger keeps a 44px touch target.
 */
export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <div className="no-scrollbar -mx-4 overflow-x-auto border-b px-4 md:mx-0 md:px-0">
      <TabsPrimitive.List
        className={cn("flex w-max min-w-full items-end gap-1 md:gap-2", className)}
        {...props}
      />
    </div>
  );
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "-mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 border-transparent px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40 data-[state=active]:border-info data-[state=active]:text-info-strong",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content className={cn("mt-4 outline-none md:mt-6", className)} {...props} />
  );
}
