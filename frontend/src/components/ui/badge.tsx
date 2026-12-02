import * as React from "react";
import { cn } from "@/lib/utils";
import { TONES, type Tone } from "./tones";

export interface BadgeProps extends React.ComponentProps<"span"> {
  tone?: Tone;
  dot?: boolean;
}

/** Small pill with a tinted background and matching darker text. */
export function Badge({ tone = "slate", dot = false, className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        TONES[tone].soft,
        className,
      )}
      {...props}
    >
      {dot && <span className={cn("size-1.5 rounded-full", TONES[tone].dot)} />}
      {children}
    </span>
  );
}
