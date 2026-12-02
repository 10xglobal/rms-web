import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Tone } from "@/components/ui/tones";
import { IconTile } from "./icon-tile";

export interface KpiCardProps {
  label: string;
  value: ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  /** Percentage change, positive or negative. */
  delta?: number;
  /** When a rise is bad (for example outstanding balance) flip the colours. */
  deltaInverted?: boolean;
  hint?: string;
  className?: string;
}

export function KpiCard({
  label,
  value,
  icon,
  tone = "blue",
  delta,
  deltaInverted = false,
  hint,
  className,
}: KpiCardProps) {
  const positive = delta !== undefined && delta >= 0;
  const good = deltaInverted ? !positive : positive;
  return (
    <Card
      className={cn(
        "flex flex-col-reverse items-start gap-3 p-4 md:flex-row md:justify-between md:p-5",
        className,
      )}
    >
      <div className="max-w-full min-w-0">
        <p className="text-xs font-medium text-muted-foreground md:text-sm">{label}</p>
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <p className="tabular text-lg font-bold text-navy-800 md:text-xl">{value}</p>
          {delta !== undefined && (
            <span
              className={cn(
                "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-semibold",
                good ? "bg-success-soft text-success-strong" : "bg-danger-soft text-danger-strong",
              )}
            >
              {positive ? (
                <ArrowUpRight className="size-3" />
              ) : (
                <ArrowDownRight className="size-3" />
              )}
              {Math.abs(delta).toFixed(1)}%
            </span>
          )}
        </div>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </div>
      {icon && <IconTile icon={icon} tone={tone} />}
    </Card>
  );
}
