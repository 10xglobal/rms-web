"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

const TRIGGER_DISTANCE = 72;
const MAX_PULL = 110;
const DAMPING = 0.5;

export interface PullToRefreshProps {
  /** Resolve when fresh data has loaded. The spinner stays until then. */
  onRefresh: () => Promise<unknown>;
  children: ReactNode;
  className?: string;
}

/**
 * Touch only pull to refresh. Starts when the page is scrolled to the top and the finger drags
 * down. Ignored inside dialogs and sheets. Mouse and desktop users are not affected.
 */
export function PullToRefresh({ onRefresh, children, className }: PullToRefreshProps) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef<number | null>(null);
  const pullRef = useRef(0);
  const refreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    function setPullValue(value: number) {
      pullRef.current = value;
      setPull(value);
    }

    function onTouchStart(e: TouchEvent) {
      const target = e.target as HTMLElement | null;
      const blocked = target?.closest('[role="dialog"], [data-no-pull], input, textarea, select');
      if (refreshingRef.current || blocked || window.scrollY > 0 || e.touches.length !== 1) return;
      startY.current = e.touches[0]?.clientY ?? null;
    }

    function onTouchMove(e: TouchEvent) {
      if (startY.current === null) return;
      const dy = (e.touches[0]?.clientY ?? 0) - startY.current;
      if (dy <= 0 || window.scrollY > 0) {
        if (pullRef.current !== 0) setPullValue(0);
        return;
      }
      setPullValue(Math.min(MAX_PULL, dy * DAMPING));
    }

    async function onTouchEnd() {
      if (startY.current === null) return;
      startY.current = null;
      if (pullRef.current < TRIGGER_DISTANCE * DAMPING) {
        setPullValue(0);
        return;
      }
      refreshingRef.current = true;
      setRefreshing(true);
      setPullValue(TRIGGER_DISTANCE * DAMPING);
      try {
        await onRefreshRef.current();
      } finally {
        refreshingRef.current = false;
        setRefreshing(false);
        setPullValue(0);
      }
    }

    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: true });
    document.addEventListener("touchend", onTouchEnd);
    document.addEventListener("touchcancel", onTouchEnd);
    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  const ready = pull >= TRIGGER_DISTANCE * DAMPING;
  return (
    <div className={className}>
      <div
        aria-hidden={!refreshing && pull === 0}
        role="status"
        className="pointer-events-none flex items-end justify-center overflow-hidden lg:hidden"
        style={{
          height: pull,
          transition: startY.current === null ? "height 180ms ease-out" : "none",
        }}
      >
        <span className="mb-2 flex size-9 items-center justify-center rounded-full bg-card text-info shadow-soft">
          {refreshing ? (
            <Loader2 className="size-5 animate-spin" />
          ) : (
            <RefreshCw
              className={cn("size-5 transition-transform", ready && "rotate-180")}
              style={{ opacity: Math.min(1, pull / 30) }}
            />
          )}
        </span>
        <span className="sr-only">{refreshing ? "Refreshing" : ""}</span>
      </div>
      {children}
    </div>
  );
}
