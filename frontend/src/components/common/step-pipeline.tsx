import { Check, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { TONES, type Tone } from "@/components/ui/tones";

export interface PipelineStep {
  key: string;
  label: string;
  icon?: LucideIcon;
  /** Each step keeps its own colour. */
  tone?: Tone;
}

export interface StepPipelineProps {
  steps: PipelineStep[];
  /** Key of the current step. Steps before it are complete, steps after are upcoming. */
  current: string;
  /** `dark` is for use on a navy band. */
  theme?: "light" | "dark";
  className?: string;
}

/**
 * Horizontal stepper: circular nodes joined by one continuous line, with a label under each.
 * All circles are the same size. Completed steps are filled with a check, the current step is
 * filled in its own colour with a ring and a bold label, upcoming steps are muted outlines.
 * Lines: solid amber between completed steps, solid navy into the current step, grey dashed
 * after it. The padding keeps the current ring from being clipped by the scroll container.
 */
export function StepPipeline({ steps, current, theme = "light", className }: StepPipelineProps) {
  const currentIndex = steps.findIndex((s) => s.key === current);
  const dark = theme === "dark";

  return (
    <ol
      className={cn(
        "flex w-full items-start overflow-x-auto p-1.5",
        dark && "rounded-2xl bg-navy-800 p-4",
        className,
      )}
    >
      {steps.map((step, index) => {
        const state =
          index < currentIndex ? "done" : index === currentIndex ? "current" : "upcoming";
        const tone = TONES[step.tone ?? "blue"];
        const Icon = step.icon;
        return (
          <li
            key={step.key}
            aria-current={state === "current" ? "step" : undefined}
            className="relative flex min-w-[52px] flex-1 flex-col items-center gap-2 text-center sm:min-w-[72px]"
          >
            {/* Line from the previous circle's edge to this circle's edge (circle is 40px). */}
            {index > 0 && (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-5 right-[calc(50%+20px)] left-[calc(-50%+20px)] -translate-y-1/2",
                  state === "upcoming"
                    ? cn("border-t-2 border-dashed", dark ? "border-white/30" : "border-input")
                    : cn(
                        "h-0.5 rounded-full",
                        state === "done" ? "bg-amber-500" : dark ? "bg-white" : "bg-navy-800",
                      ),
                )}
              />
            )}
            <span
              className={cn(
                "relative flex size-10 items-center justify-center rounded-full border-2 transition-colors",
                state === "done" && cn(tone.solid, "border-transparent"),
                state === "current" &&
                  cn(
                    tone.solid,
                    "border-transparent ring-4 ring-offset-2",
                    tone.ring,
                    dark ? "ring-offset-navy-800" : "ring-offset-card",
                  ),
                state === "upcoming" &&
                  (dark
                    ? "border-white/30 text-white/60"
                    : "border-input bg-card text-muted-foreground"),
              )}
            >
              {state === "done" ? (
                <Check className="size-5" />
              ) : Icon ? (
                <Icon className="size-5" />
              ) : (
                <span className="text-sm font-bold">{index + 1}</span>
              )}
            </span>
            <span
              className={cn(
                "line-clamp-2 w-full px-0 text-center text-[10px] leading-tight font-medium tracking-tight min-[400px]:text-[11px] sm:px-0.5 sm:text-xs sm:tracking-normal",
                state === "upcoming"
                  ? dark
                    ? "text-white/60"
                    : "text-muted-foreground"
                  : dark
                    ? "text-white"
                    : "text-foreground",
                state === "current" && "font-bold",
              )}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Ready made step sets from the design brief. */
export const INVOICE_STEPS: PipelineStep[] = [
  { key: "DRAFT", label: "Draft", tone: "slate" },
  { key: "SENT", label: "Sent", tone: "blue" },
  { key: "PARTLY_PAID", label: "Partly paid", tone: "orange" },
  { key: "PAID", label: "Paid", tone: "green" },
];

export const MOVE_OUT_STEPS: PipelineStep[] = [
  { key: "INSPECTION", label: "Inspection", tone: "purple" },
  { key: "COMPARISON", label: "Comparison", tone: "blue" },
  { key: "DEDUCTIONS", label: "Deductions", tone: "orange" },
  { key: "SIGNATURES", label: "Signatures", tone: "teal" },
  { key: "SETTLEMENT", label: "Settlement", tone: "green" },
];
