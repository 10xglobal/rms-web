"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SwipeHandle, useSwipeToClose } from "./swipe-to-close";

/** Drawer built on the dialog primitive. The bottom side is the mobile bottom sheet. */
export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetTitle = DialogPrimitive.Title;
export const SheetDescription = DialogPrimitive.Description;

const SIDE_CLASSES = {
  left: "inset-y-0 left-0 w-72 max-w-[85vw] data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left",
  right:
    "inset-y-0 right-0 w-72 max-w-[85vw] data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right",
  bottom:
    "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-3xl border-t pb-[env(safe-area-inset-bottom)] data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
} as const;

export function SheetContent({
  className,
  children,
  side = "left",
  showHandle = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  side?: keyof typeof SIDE_CLASSES;
  /** Bottom sheets show a grab handle that can be dragged down to close. */
  showHandle?: boolean;
}) {
  const swipe = useSwipeToClose();
  const bottom = side === "bottom";
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-navy-950/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content
        ref={swipe.contentRef}
        className={cn(
          "fixed z-50 flex flex-col bg-card shadow-pop outline-none data-[state=closed]:animate-out data-[state=open]:animate-in",
          SIDE_CLASSES[side],
          className,
        )}
        {...props}
      >
        {bottom && showHandle && <SwipeHandle {...swipe.handleProps} />}
        {children}
        {bottom && (
          <DialogPrimitive.Close
            ref={swipe.closeRef}
            className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted"
          >
            <X className="size-5" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
