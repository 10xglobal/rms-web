import type { LeaseStatus, Prisma } from '@prisma/client';
import { diffDays, isoDate } from '../common/time/dates';
import type { IsoDate } from '../common/time/dates';

/** A unit has at most one lease in one of these statuses (partial unique index). */
export const LIVE_LEASE_STATUSES: LeaseStatus[] = ['ACTIVE', 'MOVE_OUT', 'EXPIRED'];

/** ACTIVE with an end date in the past is reported EXPIRED until the sync job persists it. */
export function reportedLeaseStatus(status: LeaseStatus, endDate: Date, today: IsoDate): LeaseStatus {
  return status === 'ACTIVE' && isoDate(endDate) < today ? 'EXPIRED' : status;
}

export function daysToExpiry(endDate: Date, today: IsoDate): number {
  return diffDays(isoDate(endDate), today);
}

/** Where clause for a reported status, so filters agree with what the API returns. */
export function leaseStatusWhere(status: LeaseStatus, today: Date): Prisma.LeaseWhereInput {
  if (status === 'EXPIRED') return { OR: [{ status: 'EXPIRED' }, { status: 'ACTIVE', endDate: { lt: today } }] };
  if (status === 'ACTIVE') return { status: 'ACTIVE', endDate: { gte: today } };
  return { status };
}
