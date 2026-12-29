import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { testDatabaseUrl } from './test-env';

/**
 * Brings the e2e database up to the latest migration (creates it when missing). Non destructive:
 * suites that need a clean slate call resetTestData() from test/utils/db.ts.
 */
export default function globalSetup(): void {
  execSync('npx prisma migrate deploy', {
    cwd: join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    stdio: 'pipe',
  });
}
