"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { toast as sonner } from "sonner";
import { IconTile } from "@/components/common/icon-tile";
import type { Tone } from "@/components/ui/tones";
import { cn } from "@/lib/utils";

export type ToastVariant = "success" | "error" | "warning" | "info" | "loading";

const VARIANTS: Record<ToastVariant, { icon: LucideIcon; tone: Tone; bar: string }> = {
  success: { icon: CheckCircle2, tone: "green", bar: "bg-success" },
  error: { icon: XCircle, tone: "red", bar: "bg-danger" },
  warning: { icon: AlertTriangle, tone: "amber", bar: "bg-amber-500" },
  info: { icon: Info, tone: "blue", bar: "bg-info" },
  loading: { icon: Loader2, tone: "navy", bar: "bg-navy-800" },
};

const DEFAULT_MS = 4000;
const ERROR_MS = 6000;

interface ToastCardProps {
  id: string | number;
  variant: ToastVariant;
  title: string;
  description?: string;
  durationMs: number;
}

/** The white notification card: icon tile, title, description, close button and a countdown bar. */
function ToastCard({ id, variant, title, description, durationMs }: ToastCardProps) {
  const { icon: Icon, tone, bar } = VARIANTS[variant];
  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className="relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-pop"
    >
      <div className="flex items-start gap-3 py-3 pr-1 pl-3">
        <IconTile
          icon={Icon}
          tone={tone}
          variant="soft"
          className={variant === "loading" ? "[&>svg]:animate-spin" : undefined}
        />
        <div className="min-w-0 flex-1 py-0.5">
          <p className="text-sm leading-5 font-bold text-navy-900">{title}</p>
          {description && (
            <p className="mt-0.5 text-sm leading-5 break-words text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label="Dismiss notification"
          onClick={() => sonner.dismiss(id)}
          className="-my-1 flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <X className="size-4" />
        </button>
      </div>
      {variant !== "loading" && (
        <div aria-hidden="true" className="h-1 w-full bg-slate-100">
          <div
            className={cn("toast-bar h-full origin-left", bar)}
            style={{ animationDuration: `${durationMs}ms` }}
          />
        </div>
      )}
    </div>
  );
}

function show(variant: ToastVariant, title: string, description?: string) {
  const durationMs = variant === "error" ? ERROR_MS : DEFAULT_MS;
  return sonner.custom(
    (id) => (
      <ToastCard
        id={id}
        variant={variant}
        title={title}
        description={description}
        durationMs={durationMs}
      />
    ),
    { duration: variant === "loading" ? Infinity : durationMs },
  );
}

/**
 * App toasts. Every call takes a short title and an optional description line, for example
 * `toast.success("Signature saved", "Tenant signature added to the inspection.")`.
 */
export const toast = {
  success: (title: string, description?: string) => show("success", title, description),
  error: (title: string, description?: string) => show("error", title, description),
  warning: (title: string, description?: string) => show("warning", title, description),
  info: (title: string, description?: string) => show("info", title, description),
  loading: (title: string, description?: string) => show("loading", title, description),
  dismiss: (id?: string | number) => sonner.dismiss(id),
};
