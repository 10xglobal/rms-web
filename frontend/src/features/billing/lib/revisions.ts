import { addDays, differenceInCalendarDays, parseISO } from "date-fns";
import type { Bps, Cents, IsoDate, Lease } from "@/lib/api/types";
import { toIsoDate } from "@/lib/utils/date";

/** New rent after an annual increase: `rent + rent x bps / 10000`, rounded half up, integer cents. */
export function revisedRent(currentRentCents: Cents, rateBps: Bps): Cents {
  const increase = Math.floor((currentRentCents * rateBps * 2 + 10_000) / 20_000);
  return currentRentCents + increase;
}

export interface UpcomingRevision {
  lease: Lease;
  effectiveDate: IsoDate;
  daysAway: number;
  rateBps: Bps;
  oldRentCents: Cents;
  newRentCents: Cents;
}

/**
 * Leases whose annual rent increase lands within the next `windowDays` days (today included).
 * Only live leases are revised, and a lease that ends before its anniversary is never revised.
 * The rate is the lease override when set, otherwise the global default. Soonest first.
 */
export function upcomingRevisions(
  leases: readonly Lease[],
  today: IsoDate,
  windowDays: number,
  defaultRateBps: Bps,
): UpcomingRevision[] {
  const last = toIsoDate(addDays(parseISO(today), windowDays));
  return leases
    .filter(
      (l) =>
        l.status === "ACTIVE" &&
        l.nextRevisionDate >= today &&
        l.nextRevisionDate <= last &&
        l.nextRevisionDate <= l.endDate,
    )
    .map((lease) => {
      const rateBps = lease.rentIncreaseBps ?? defaultRateBps;
      return {
        lease,
        effectiveDate: lease.nextRevisionDate,
        daysAway: differenceInCalendarDays(parseISO(lease.nextRevisionDate), parseISO(today)),
        rateBps,
        oldRentCents: lease.monthlyRentCents,
        newRentCents: revisedRent(lease.monthlyRentCents, rateBps),
      };
    })
    .sort(
      (a, b) =>
        a.effectiveDate.localeCompare(b.effectiveDate) ||
        a.lease.unitNo.localeCompare(b.lease.unitNo, undefined, { numeric: true }),
    );
}
