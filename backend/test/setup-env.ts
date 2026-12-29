import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testDatabaseUrl } from './test-env';

process.env.DATABASE_URL = testDatabaseUrl();
process.env.NODE_ENV = 'test';
// The suites log in and call far more often than a person would, so lift both per IP limits.
// Always set, never ??=: test-env.ts loads .env first, whose 600 a minute would trip the suites (QA-02).
process.env.AUTH_RATE_LIMIT_PER_MINUTE = '1000';
process.env.API_RATE_LIMIT_PER_MINUTE = '100000';
process.env.TZ = 'Asia/Colombo';
// Suites read links from the in memory outbox, so they never depend on a developer's SMTP setting.
process.env.EMAIL_DRIVER = 'log';
// Never reach a real SMS or WhatsApp provider from a test run.
process.env.SMS_DRIVER = 'log';
process.env.WHATSAPP_DRIVER = 'log';
// Uploads from the suites go to a throwaway folder, never the dev storage.
process.env.LOCAL_STORAGE_DIR = join(tmpdir(), 'rms-e2e-storage');
