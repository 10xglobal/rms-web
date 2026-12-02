import { Building2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** Placeholder RMS logo: amber tile with a building mark and the product name. */
export function Logo({
  showText = true,
  theme = "dark",
  className,
}: {
  showText?: boolean;
  /** `dark` text is for light backgrounds, `light` text is for navy backgrounds. */
  theme?: "dark" | "light";
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-navy-900 shadow-sm">
        <Building2 className="size-5" strokeWidth={2.4} />
      </span>
      {showText && (
        <span
          className={cn(
            "text-xl font-extrabold tracking-tight",
            theme === "light" ? "text-white" : "text-navy-800",
          )}
        >
          RMS
        </span>
      )}
    </div>
  );
}
