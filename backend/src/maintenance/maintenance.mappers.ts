import type { Prisma } from '@prisma/client';
import type { MaintenanceJob } from '../contract/types';
import { toCents } from '../common/money/money';
import { isoDateTime, isoDateTimeOrNull } from '../common/time/dates';

export const JOB_INCLUDE = {
  unit: { select: { unitNo: true } },
  lease: { select: { tenant: { select: { fullName: true } } } },
  assignedTo: { select: { name: true } },
  costLines: { select: { total: true } },
} satisfies Prisma.MaintenanceJobInclude;
export type JobRow = Prisma.MaintenanceJobGetPayload<{ include: typeof JOB_INCLUDE }>;

export const PRIORITY_RANK: Record<MaintenanceJob['priority'], number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

export function toMaintenanceJob(row: JobRow): MaintenanceJob {
  return {
    id: row.id,
    number: row.number,
    unitId: row.unitId,
    unitNo: row.unit.unitNo,
    leaseId: row.leaseId,
    tenantName: row.lease?.tenant.fullName ?? null,
    title: row.title,
    description: row.description,
    priority: row.priority,
    status: row.status,
    chargeableToTenant: row.chargeableToTenant,
    assignedToId: row.assignedToId,
    assignedToName: row.assignedTo?.name ?? null,
    requestedById: row.requestedById,
    totalCostCents: row.costLines.reduce((sum, l) => sum + toCents(l.total), 0),
    invoiceId: row.invoiceId,
    reportedAt: isoDateTime(row.reportedAt),
    completedAt: isoDateTimeOrNull(row.completedAt),
  };
}
