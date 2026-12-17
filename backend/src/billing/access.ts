import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { addDays, type IsoDate, startOfColomboDay } from '../common/time/dates';
import type { Db } from '../prisma/prisma.service';

/** Lease filter that limits a tenant to their own leases (handover 2.5). Staff see everything. */
export function ownLeases(user: AuthUser): Prisma.LeaseWhereInput | undefined {
  return user.role === 'TENANT' ? { tenantId: user.tenantId ?? '' } : undefined;
}

/** 404 for an unknown lease, 403 for another tenant's lease (handover 2.6). */
export async function assertLeaseAccess(db: Db, leaseId: string, user: AuthUser, what = 'Lease'): Promise<void> {
  const lease = await db.lease.findUnique({ where: { id: leaseId }, select: { tenantId: true } });
  if (!lease) throw Errors.notFound(what);
  if (user.role === 'TENANT' && lease.tenantId !== user.tenantId) throw Errors.forbidden();
}

/** Inclusive Colombo date range on a timestamp column. */
export function momentRange(from?: IsoDate, to?: IsoDate): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: startOfColomboDay(from) } : {}),
    ...(to ? { lt: startOfColomboDay(addDays(to, 1)) } : {}),
  };
}
