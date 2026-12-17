import type { PrismaClient } from '@prisma/client';
import { assertTestDatabase } from '../test-env';

/** Empties every table of the e2e database. Refuses to touch a database not named *_test. */
export async function resetTestData(prisma: PrismaClient): Promise<void> {
  assertTestDatabase(process.env.DATABASE_URL ?? '');
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}
