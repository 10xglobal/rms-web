import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export type SequencePrefix = 'INV' | 'RCT' | 'MJ';

const WIDTH: Record<SequencePrefix, number> = { INV: 6, RCT: 6, MJ: 4 };

export function formatDocumentNumber(prefix: SequencePrefix, year: number, value: number): string {
  return `${prefix}-${year}-${String(value).padStart(WIDTH[prefix], '0')}`;
}

/**
 * Human numbers (handover 2.3): INV-2026-000123, RCT-2026-000045, MJ-2026-0042. Sequential per
 * prefix and year. Must be called inside the transaction that inserts the record, so a rollback
 * also rolls the counter back (no gaps) and the row lock prevents duplicates.
 */
@Injectable()
export class DocumentSequenceService {
  async next(tx: Prisma.TransactionClient, prefix: SequencePrefix, year: number): Promise<string> {
    const key = `${prefix}-${year}`;
    const rows = await tx.$queryRaw<{ value: number }[]>`
      INSERT INTO "DocumentSequence" ("key", "value") VALUES (${key}, 1)
      ON CONFLICT ("key") DO UPDATE SET "value" = "DocumentSequence"."value" + 1
      RETURNING "value"`;
    return formatDocumentNumber(prefix, year, Number(rows[0].value));
  }
}
