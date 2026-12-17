import type { InspectionType } from '@prisma/client';
import { fromCents } from '../common/money/money';
import type { Db } from '../prisma/prisma.service';

/**
 * Copies the unit inventory into a new inspection, with a snapshot of each replacement cost. A
 * move-out starts from what the latest move-in found, so the comparison is like for like. Shared by
 * the API and the seed.
 */
export async function copyInventoryLines(
  db: Db,
  inspection: { id: string; leaseId: string; unitId: string; type: InspectionType },
): Promise<void> {
  const moveIn =
    inspection.type === 'MOVE_OUT'
      ? await db.inspection.findFirst({
          where: { leaseId: inspection.leaseId, type: 'MOVE_IN', id: { not: inspection.id } },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          include: { lines: true },
        })
      : null;
  const before = new Map((moveIn?.lines ?? []).map((l) => [l.itemId, l]));
  const items = await db.inventoryItem.findMany({ where: { unitId: inspection.unitId }, orderBy: [{ category: 'asc' }, { name: 'asc' }, { id: 'asc' }] });
  await db.inspectionLine.createMany({
    data: items.map((item, position) => {
      const seen = before.get(item.id);
      const quantity = seen ? seen.quantityFound : item.quantity;
      return {
        inspectionId: inspection.id,
        itemId: item.id,
        itemName: item.name,
        category: item.category,
        position,
        quantityExpected: quantity,
        quantityFound: quantity,
        condition: seen ? seen.condition : item.condition,
        replacementCost: item.replacementCost,
      };
    }),
  });
}

/** Total deduction (move-out only), and SCHEDULED to IN_PROGRESS on the first edit when `start`. */
export async function recalcInspection(db: Db, id: string, type: InspectionType, start: boolean): Promise<void> {
  const sum = await db.inspectionLine.aggregate({ where: { inspectionId: id }, _sum: { deduction: true } });
  await db.inspection.update({
    where: { id },
    data: { totalDeduction: type === 'MOVE_OUT' ? (sum._sum.deduction ?? fromCents(0)) : fromCents(0), ...(start ? { status: 'IN_PROGRESS' } : {}) },
  });
}
