import { CalendarClock } from "lucide-react";
import { DateText } from "@/components/common/date-text";
import { IconTile } from "@/components/common/icon-tile";
import { Progress } from "@/components/ui/progress";
import { TONES, type Tone } from "@/components/ui/tones";
import type { Lease } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { expiryLabel, expiryTone, plural, termProgress } from "../lib/expiry";

const PROGRESS_TONE = {
  red: "danger",
  orange: "warning",
  amber: "amber",
  green: "success",
} as const;

/**
 * Countdown to the lease end date: days left in large type, a term progress bar and the dates.
 * The colour follows the alert windows (green, amber 90, orange 60, red 30 and past).
 */
export function ExpiryCountdown({
  lease,
  className,
}: {
  lease: Pick<Lease, "status" | "startDate" | "endDate" | "daysToExpiry" | "moveOutDate">;
  className?: string;
}) {
  const live = lease.status === "ACTIVE" || lease.status === "EXPIRED";
  const tone: Tone = live ? expiryTone(lease.daysToExpiry) : "slate";
  const days = lease.daysToExpiry;
  const progress = termProgress(lease.startDate, lease.endDate, days);
  const barTone = PROGRESS_TONE[tone as keyof typeof PROGRESS_TONE] ?? "info";

  return (
    <div className={cn("rounded-2xl border bg-card p-4 shadow-soft md:p-5", className)}>
      <div className="flex items-center gap-3">
        <IconTile icon={CalendarClock} tone={tone} variant="soft" />
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">Lease expiry</p>
          {live ? (
            <p
              className={cn("tabular text-xl leading-tight font-bold", TONES[tone].text)}
              aria-live="polite"
            >
              {days >= 0 ? plural(days, "day") : `${plural(Math.abs(days), "day")} overdue`}
            </p>
          ) : (
            <p className="text-xl leading-tight font-bold text-navy-800">
              {lease.status === "MOVE_OUT" ? "Moving out" : "Lease closed"}
            </p>
          )}
        </div>
        <p className="ml-auto text-right text-xs text-muted-foreground">
          {live ? expiryLabel(days) : lease.moveOutDate ? "Move out" : ""}
          {!live && lease.moveOutDate && (
            <>
              <br />
              <DateText value={lease.moveOutDate} />
            </>
          )}
        </p>
      </div>
      <Progress
        className="mt-4"
        value={progress}
        tone={live ? barTone : "info"}
        aria-label="Lease term elapsed"
      />
      <div className="mt-2 flex justify-between text-xs text-muted-foreground">
        <span>
          Start <DateText value={lease.startDate} />
        </span>
        <span>
          End <DateText value={lease.endDate} />
        </span>
      </div>
    </div>
  );
}
