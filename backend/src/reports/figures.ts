import { Prisma } from '@prisma/client';
import type { Cents } from '../common/money/money';
import { toCents } from '../common/money/money';
import { APP_TIMEZONE, firstOfMonth, lastOfMonth, type Month } from '../common/time/dates';
import type { Db } from '../prisma/prisma.service';

/**
 * Money figures shared by the dashboard and the reports (handover 4.11), so every screen agrees.
 * Collected and income exclude DEPOSIT_ADJUSTMENT (D8) and reversed payments (the money never
 * arrived). Months are Colombo calendar months "YYYY-MM".
 */

type MonthSums = Map<Month, Cents>;

function toMap(rows: { month: string; total: Prisma.Decimal | null }[]): MonthSums {
  return new Map(rows.map((r) => [r.month, toCents(r.total)]));
}

/** Non void, non PENALTY invoices by due date month. */
export async function billedByMonth(db: Db, from: Month, to: Month): Promise<MonthSums> {
  const rows = await db.$queryRaw<{ month: string; total: Prisma.Decimal | null }[]>`
    SELECT to_char("dueDate", 'YYYY-MM') AS month, SUM("amount") AS total
    FROM "Invoice"
    WHERE "status" <> 'VOID' AND "type" <> 'PENALTY'
      AND "dueDate" BETWEEN ${firstOfMonth(from)}::date AND ${lastOfMonth(to)}::date
    GROUP BY 1`;
  return toMap(rows);
}

/** Cash received, by the Colombo month of paidAt. */
export async function collectedByMonth(db: Db, from: Month, to: Month): Promise<MonthSums> {
  const rows = await db.$queryRaw<{ month: string; total: Prisma.Decimal | null }[]>`
    SELECT to_char("paidAt" AT TIME ZONE ${APP_TIMEZONE}, 'YYYY-MM') AS month, SUM("amount") AS total
    FROM "Payment"
    WHERE "method" <> 'DEPOSIT_ADJUSTMENT' AND "status" = 'POSTED'
      AND to_char("paidAt" AT TIME ZONE ${APP_TIMEZONE}, 'YYYY-MM') BETWEEN ${from} AND ${to}
    GROUP BY 1`;
  return toMap(rows);
}

export interface IncomeSplit {
  rentCents: Cents;
  maintenanceCents: Cents;
  penaltiesCents: Cents;
  totalCents: Cents;
}

/** Income split by what the allocations paid, by the month the payment was received. */
export async function incomeByMonth(db: Db, from: Month, to: Month): Promise<Map<Month, IncomeSplit>> {
  const rows = await db.$queryRaw<{ month: string; kind: string; total: Prisma.Decimal | null }[]>`
    SELECT to_char(p."paidAt" AT TIME ZONE ${APP_TIMEZONE}, 'YYYY-MM') AS month,
      CASE
        WHEN a."targetType" = 'PENALTY' THEN 'PENALTY'
        WHEN i."type" = 'RENT' THEN 'RENT'
        WHEN i."type" = 'MAINTENANCE' THEN 'MAINTENANCE'
        ELSE 'PENALTY'
      END AS kind,
      SUM(a."amount") AS total
    FROM "PaymentAllocation" a
    JOIN "Payment" p ON p."id" = a."paymentId"
    LEFT JOIN "Invoice" i ON i."id" = a."invoiceId"
    WHERE p."method" <> 'DEPOSIT_ADJUSTMENT' AND p."status" = 'POSTED'
      AND to_char(p."paidAt" AT TIME ZONE ${APP_TIMEZONE}, 'YYYY-MM') BETWEEN ${from} AND ${to}
    GROUP BY 1, 2`;
  const out = new Map<Month, IncomeSplit>();
  for (const row of rows) {
    const split = out.get(row.month) ?? { rentCents: 0, maintenanceCents: 0, penaltiesCents: 0, totalCents: 0 };
    const cents = toCents(row.total);
    if (row.kind === 'RENT') split.rentCents += cents;
    else if (row.kind === 'MAINTENANCE') split.maintenanceCents += cents;
    else split.penaltiesCents += cents;
    split.totalCents += cents;
    out.set(row.month, split);
  }
  return out;
}

/** Expenses by date month. */
export async function expensesByMonth(db: Db, from: Month, to: Month): Promise<MonthSums> {
  const rows = await db.$queryRaw<{ month: string; total: Prisma.Decimal | null }[]>`
    SELECT to_char("date", 'YYYY-MM') AS month, SUM("amount") AS total
    FROM "Expense"
    WHERE "date" BETWEEN ${firstOfMonth(from)}::date AND ${lastOfMonth(to)}::date
    GROUP BY 1`;
  return toMap(rows);
}
