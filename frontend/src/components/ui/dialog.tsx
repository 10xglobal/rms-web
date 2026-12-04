"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SwipeHandle, useSwipeToClose } from "./swipe-to-close";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        "fixed inset-0 z-50 bg-navy-950/50 backdrop-blur-[2px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Below md: a bottom sheet (full width, rounded top, drag handle, swipe down to close).
 * From md up: a centred dialog.
 */
export function DialogContent({
  className,
  children,
  hideClose = false,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & { hideClose?: boolean }) {
  const swipe = useSwipeToClose();
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={swipe.contentRef}
        className={cn(
          "fixed z-50 grid gap-4 border bg-card shadow-pop outline-none data-[state=closed]:animate-out data-[state=open]:animate-in",
          // Bottom sheet on phones.
          "inset-x-0 bottom-0 max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border-b-0 px-5 pt-0 pb-[calc(1.5rem+env(safe-area-inset-bottom))] data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
          // Centred dialog from md.
          "md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border-b md:p-6 md:data-[state=closed]:fade-out-0 md:data-[state=closed]:slide-out-to-bottom-0 md:data-[state=closed]:zoom-out-95 md:data-[state=open]:fade-in-0 md:data-[state=open]:slide-in-from-bottom-0 md:data-[state=open]:zoom-in-95",
          className,
        )}
        {...props}
      >
        <SwipeHandle {...swipe.handleProps} className="-mx-5 md:hidden" />
        {children}
        {/* Always present so swipe to close can trigger it, only visible when hideClose is off. */}
        <DialogPrimitive.Close
          ref={swipe.closeRef}
          tabIndex={hideClose ? -1 : 0}
          aria-hidden={hideClose || undefined}
          className={cn(
            "absolute top-2 right-2 flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted md:top-4 md:right-4 md:size-11 lg:size-9",
            hideClose && "sr-only",
          )}
        >
          <X className="size-5 md:size-4" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1.5", className)} {...props} />;
}

export function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-lg font-semibold", className)} {...props} />;
}

export function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}
