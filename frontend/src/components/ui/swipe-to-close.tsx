"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const CLOSE_DISTANCE = 100;

/**
 * Lets a bottom sheet be dragged down by its handle. The content follows the finger and the sheet
 * closes by clicking its (visually hidden or visible) close button once dragged far enough.
 */
export function useSwipeToClose() {
  const contentRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const startY = React.useRef<number | null>(null);

  const handleProps = {
    onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
      startY.current = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
      if (contentRef.current) contentRef.current.style.transition = "none";
    },
    onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
      if (startY.current === null || !contentRef.current) return;
      const dy = Math.max(0, e.clientY - startY.current);
      contentRef.current.style.transform = `translateY(${dy}px)`;
    },
    onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
      if (startY.current === null || !contentRef.current) return;
      const dy = e.clientY - startY.current;
      startY.current = null;
      const node = contentRef.current;
      node.style.transition = "transform 150ms ease-out";
      if (dy > CLOSE_DISTANCE) closeRef.current?.click();
      node.style.transform = "";
    },
    onPointerCancel() {
      startY.current = null;
      if (contentRef.current) contentRef.current.style.transform = "";
    },
  };

  return { contentRef, closeRef, handleProps };
}

/** The grab bar at the top of a bottom sheet. Hidden from assistive tech, Close is the accessible path. */
export function SwipeHandle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-6 shrink-0 cursor-grab touch-none items-center justify-center",
        className,
      )}
      {...props}
    >
      <span className="h-1.5 w-10 rounded-full bg-navy-100" />
    </div>
  );
}
