import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { TONES, type Tone } from "@/components/ui/tones";

const SIZES = {
  sm: { box: "size-8 rounded-lg", icon: "size-4" },
  md: { box: "size-10 rounded-xl", icon: "size-5" },
  lg: { box: "size-12 rounded-xl", icon: "size-6" },
} as const;

export interface IconTileProps {
  icon: LucideIcon;
  tone?: Tone;
  /** `solid` is a filled tile with a white icon, `soft` is a pale tint with a coloured icon. */
  variant?: "solid" | "soft";
  size?: keyof typeof SIZES;
  className?: string;
}

/** Rounded square tile holding a line icon, used across lists, KPI cards and headers. */
export function IconTile({
  icon: Icon,
  tone = "blue",
  variant = "solid",
  size = "md",
  className,
}: IconTileProps) {
  const s = SIZES[size];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        s.box,
        variant === "solid" ? TONES[tone].solid : TONES[tone].soft,
        className,
      )}
    >
      <Icon className={s.icon} strokeWidth={2} />
    </span>
  );
}
