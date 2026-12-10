import type { IsoDate } from '../contract/types';
import { dbDate, firstOfMonth, isoDate, lastOfMonth, monthOf } from '../common/time/dates';
import type { Db } from '../prisma/prisma.service';

/**
 * Posts this month's copy of every recurring series (handover 4.8). A series is a category and
 * vendor pair; its latest expense up to the end of the month decides. When that row is recurring
 * and dated before this month, a copy dated the 1st is added. `recurringKey` is unique, so a rerun
 * or an overlapping run never posts twice. Returns how many copies were created.
 */
export async function postRecurringExpenses(db: Db, date: IsoDate, at: Date): Promise<number> {
  const month = monthOf(date);
  const first = firstOfMonth(month);
  const latest = await db.expense.findMany({
    where: { date: { lte: dbDate(lastOfMonth(month)) } },
    orderBy: [{ categoryId: 'asc' }, { vendor: 'asc' }, { date: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    distinct: ['categoryId', 'vendor'],
  });
  const copies = latest
    .filter((e) => e.recurring && isoDate(e.date) < first)
    .map((e) => ({
      categoryId: e.categoryId,
      amount: e.amount,
      date: dbDate(first),
      vendor: e.vendor,
      description: e.description,
      recurring: true,
      createdById: e.createdById,
      recurringKey: `${e.categoryId}|${e.vendor}|${month}`,
      createdAt: at,
    }));
  if (copies.length === 0) return 0;
  const result = await db.expense.createMany({ data: copies, skipDuplicates: true });
  return result.count;
}
