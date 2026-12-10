import { parse } from 'dotenv';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateEnv } from './env';

const example = parse(readFileSync(join(__dirname, '..', '..', '.env.example')));
const strong = 'x'.repeat(40);
const production = { ...example, NODE_ENV: 'production', JWT_ACCESS_SECRET: strong, FILE_URL_SECRET: `${strong}f`, BACKUP_ENCRYPTION_KEY: `${strong}b`, CLOCK_NOW: '' };

describe('validateEnv', () => {
  it('accepts .env.example as is for development, with backups and limits defaulted', () => {
    const env = validateEnv(example);
    expect(env).toMatchObject({ NODE_ENV: 'development', API_RATE_LIMIT_PER_MINUTE: 600, AUTH_RATE_LIMIT_PER_MINUTE: 20, BACKUP_RETENTION_DAYS: 30, BACKUP_PG_DUMP: 'pg_dump' });
    expect(env.BACKUP_ENCRYPTION_KEY).toBeNull();
    expect(env.BACKUP_DATABASE_URL).toBeNull();
  });

  it('accepts a production config with strong secrets', () => {
    expect(validateEnv(production).BACKUP_ENCRYPTION_KEY).toBe(`${strong}b`);
  });

  it.each([
    ['BACKUP_ENCRYPTION_KEY', ''],
    ['BACKUP_ENCRYPTION_KEY', 'too-short'],
    ['JWT_ACCESS_SECRET', 'change-me-please-change-me-please-change-me'],
    ['FILE_URL_SECRET', 'short'],
  ])('refuses to start in production with a weak %s', (key, value) => {
    expect(() => validateEnv({ ...production, [key]: value })).toThrow(key);
  });

  it('hides the API docs in production unless asked for', () => {
    expect(validateEnv(example).API_DOCS_ENABLED).toBe(true);
    expect(validateEnv(production).API_DOCS_ENABLED).toBe(false);
    expect(validateEnv({ ...production, API_DOCS_ENABLED: 'true' }).API_DOCS_ENABLED).toBe(true);
  });

  it('refuses a frozen clock in production', () => {
    expect(() => validateEnv({ ...production, CLOCK_NOW: '2026-12-01T09:00:00+05:30' })).toThrow('CLOCK_NOW');
  });
});
