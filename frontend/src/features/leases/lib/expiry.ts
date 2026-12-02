import { differenceInCalendarDays, parseISO } from "date-fns";
import type { Lease } from "@/lib/api/types";
import type { Tone } from "@/components/ui/tones";

/** An active lease this close to its end date is flagged as expiring (matches the 60 day alert). */
export const EXPIRING_SOON_DAYS = 60;

export type ExpiryBucket = "EXPIRED" | "30" | "60" | "90" | "LATER";

export const EXPIRY_FILTER_OPTIONS = [
  { label: "Within 30 days", value: "30" },
  { label: "Within 60 days", value: "60" },
  { label: "Within 90 days", value: "90" },
  { label: "Already expired", value: "EXPIRED" },
];

/** Which expiry window a lease falls in. Only leases still running count as expiring. */
export function expiryBucket(lease: Pick<Lease, "status" | "daysToExpiry">): ExpiryBucket {
  if (lease.status === "EXPIRED" || (lease.status === "ACTIVE" && lease.daysToExpiry < 0)) {
    return "EXPIRED";
  }
  if (lease.status !== "ACTIVE") return "LATER";
  if (lease.daysToExpiry <= 30) return "30";
  if (lease.daysToExpiry <= 60) return "60";
  if (lease.daysToExpiry <= 90) return "90";
  return "LATER";
}

/** True when a lease matches an expiry filter value. Windows are cumulative ("60" includes "30"). */
export function matchesExpiryFilter(
  lease: Pick<Lease, "status" | "daysToExpiry">,
  value: string,
): boolean {
  const bucket = expiryBucket(lease);
  if (value === "EXPIRED") return bucket === "EXPIRED";
  if (bucket === "EXPIRED" || bucket === "LATER") return false;
  return Number(bucket) <= Number(value);
}

/** The status shown on badges: an active lease close to its end shows as "Expiring". */
export function leaseDisplayStatus(lease: Pick<Lease, "status" | "daysToExpiry">): string {
  if (
    lease.status === "ACTIVE" &&
    lease.daysToExpiry >= 0 &&
    lease.daysToExpiry <= EXPIRING_SOON_DAYS
  ) {
    return "EXPIRING";
  }
  return lease.status;
}

export function expiryTone(days: number): Tone {
  if (days < 0 || days <= 30) return "red";
  if (days <= 60) return "orange";
  if (days <= 90) return "amber";
  return "green";
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** "Ends in 45 days", "Ends today", "Ended 3 days ago". */
export function expiryLabel(days: number): string {
  if (days === 0) return "Ends today";
  if (days > 0) return `Ends in ${plural(days, "day")}`;
  return `Ended ${plural(Math.abs(days), "day")} ago`;
}

/** Share of the lease term that has passed, 0 to 100. */
export function termProgress(startDate: string, endDate: string, daysToExpiry: number): number {
  const total = differenceInCalendarDays(parseISO(endDate), parseISO(startDate));
  if (total <= 0) return 100;
  const elapsed = total - daysToExpiry;
  return Math.min(100, Math.max(0, Math.round((elapsed / total) * 100)));
}
