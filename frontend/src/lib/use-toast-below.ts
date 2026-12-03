"use client";

import { useCallback, useEffect, useRef } from "react";

const VAR = "--toast-top";

/**
 * For full-screen mobile wizards: keeps toasts just below the wizard header instead of over its
 * progress bar. Attach the returned ref to the header. From md: up the wizard is inline or a
 * centred dialog, so the default offset applies.
 */
export function useToastBelow<T extends HTMLElement>() {
  const cleanup = useRef<(() => void) | null>(null);

  const ref = useCallback((el: T | null) => {
    cleanup.current?.();
    cleanup.current = null;
    if (!el) return;
    const root = document.documentElement;
    const wide = window.matchMedia("(min-width: 768px)");
    const apply = () => {
      if (wide.matches) root.style.removeProperty(VAR);
      else root.style.setProperty(VAR, `${Math.round(el.getBoundingClientRect().bottom) + 8}px`);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    wide.addEventListener("change", apply);
    cleanup.current = () => {
      observer.disconnect();
      wide.removeEventListener("change", apply);
      root.style.removeProperty(VAR);
    };
  }, []);

  useEffect(
    () => () => {
      cleanup.current?.();
      cleanup.current = null;
    },
    [],
  );

  return ref;
}
