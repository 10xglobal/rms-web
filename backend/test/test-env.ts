import { config } from 'dotenv';
import { join } from 'node:path';

/** The e2e database: DATABASE_URL_TEST, never the development database. */
export function testDatabaseUrl(): string {
  config({ path: join(__dirname, '..', '.env'), quiet: true });
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('Set DATABASE_URL_TEST in backend/.env to run the e2e tests');
  assertTestDatabase(url);
  return url;
}

/** Guard for anything destructive: the database name must end in "_test". */
export function assertTestDatabase(url: string): void {
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to use database "${name}" for tests: its name must end in _test`);
  }
}
