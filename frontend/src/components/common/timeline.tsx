import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Circle } from "lucide-react";
import { cn } from "@/lib/utils";
import { TONES, type Tone } from "@/components/ui/tones";
import { DateText } from "./date-text";

export interface TimelineItem {
  id: string;
  title: string;
  description?: ReactNode;
  /** ISO timestamp. */
  at: string;
  tone?: Tone;
  icon?: LucideIcon;
}

export function Timeline({ items, className }: { items: TimelineItem[]; className?: string }) {
  return (
    <ol className={cn("relative", className)}>
      {items.map((item, index) => {
        const Icon = item.icon ?? Circle;
        return (
          <li key={item.id} className="relative flex gap-3 pb-5 last:pb-0">
            {index < items.length - 1 && (
              <span aria-hidden="true" className="absolute top-9 bottom-0 left-4 w-px bg-border" />
            )}
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full",
                TONES[item.tone ?? "blue"].soft,
              )}
            >
              <Icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-sm font-semibold">{item.title}</p>
              {item.description && (
                <p className="text-sm text-muted-foreground">{item.description}</p>
              )}
              <DateText
                value={item.at}
                withTime
                className="mt-0.5 block text-xs text-muted-foreground"
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
