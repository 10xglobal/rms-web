import type { ReactNode } from "react";
import { Inbox, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Tone } from "@/components/ui/tones";
import { IconTile } from "./icon-tile";

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  tone?: Tone;
  action?: ReactNode;
  className?: string;
  /** Heading level of the title. Use h1 when the empty state is the whole page. */
  as?: "h1" | "h2" | "h3";
}

export function EmptyState({
  title,
  description,
  icon = Inbox,
  tone = "navy",
  action,
  className,
  as: Heading = "h2",
}: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
      <IconTile icon={icon} tone={tone} variant="soft" size="lg" className="rounded-2xl" />
      <Heading className="mt-4 text-base font-semibold">{title}</Heading>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
