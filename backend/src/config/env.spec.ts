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

  it('needs PUBLIC_API_URL in production, so file links never point at localhost (QA-13)', () => {
    expect(() => validateEnv({ ...production, PUBLIC_API_URL: '' })).toThrow('PUBLIC_API_URL must be set in production');
    expect(() => validateEnv({ ...production, PUBLIC_API_URL: 'rms.example.lk' })).toThrow('http:// or https://');
    expect(validateEnv({ ...production, PUBLIC_API_URL: 'https://api.rms.example.lk/' }).PUBLIC_API_URL).toBe('https://api.rms.example.lk');
    expect(validateEnv({ ...example, PUBLIC_API_URL: '' }).PUBLIC_API_URL).toBe('http://localhost:4000');
  });

  it('refuses a frozen clock in production', () => {
    expect(() => validateEnv({ ...production, CLOCK_NOW: '2026-12-01T09:00:00+05:30' })).toThrow('CLOCK_NOW');
  });

  it('reads the S3 settings and refuses half a key pair', () => {
    const s3 = { ...example, STORAGE_DRIVER: 's3', S3_BUCKET: 'rms-files', S3_ENDPOINT: 'https://example.r2.cloudflarestorage.com', S3_FORCE_PATH_STYLE: 'false' };
    expect(validateEnv({ ...s3, S3_ACCESS_KEY_ID: 'id', S3_SECRET_ACCESS_KEY: 'secret' })).toMatchObject({
      STORAGE_DRIVER: 's3',
      S3_BUCKET: 'rms-files',
      S3_FORCE_PATH_STYLE: false,
    });
    expect(() => validateEnv({ ...s3, S3_ACCESS_KEY_ID: 'id', S3_SECRET_ACCESS_KEY: '' })).toThrow('S3_SECRET_ACCESS_KEY');
    expect(() => validateEnv({ ...example, STORAGE_DRIVER: 'ftp' })).toThrow('STORAGE_DRIVER');
  });

  it('reads the SMTP settings for real email', () => {
    const resend = { ...example, EMAIL_DRIVER: 'smtp', SMTP_HOST: 'smtp.resend.com', SMTP_PORT: '465', SMTP_SECURE: 'true', SMTP_USER: 'resend', SMTP_PASSWORD: 're_key' };
    expect(validateEnv(resend)).toMatchObject({ EMAIL_DRIVER: 'smtp', SMTP_HOST: 'smtp.resend.com', SMTP_PORT: 465, SMTP_SECURE: true });
    expect(() => validateEnv({ ...resend, SMTP_HOST: '' })).toThrow('SMTP_HOST');
    expect(() => validateEnv({ ...resend, SMTP_PASSWORD: '' })).toThrow('SMTP_PASSWORD');
    expect(() => validateEnv({ ...example, EMAIL_DRIVER: 'carrier-pigeon' })).toThrow('EMAIL_DRIVER');
  });

  it('needs the credentials of the SMS and WhatsApp provider it is set to', () => {
    expect(validateEnv({ ...example, SMS_DRIVER: 'notifylk', NOTIFYLK_USER_ID: '1', NOTIFYLK_API_KEY: 'k' })).toMatchObject({ SMS_DRIVER: 'notifylk', NOTIFYLK_SENDER_ID: 'NotifyDEMO' });
    expect(() => validateEnv({ ...example, SMS_DRIVER: 'notifylk' })).toThrow('NOTIFYLK_USER_ID, NOTIFYLK_API_KEY');
    expect(() => validateEnv({ ...example, SMS_DRIVER: 'twilio', TWILIO_ACCOUNT_SID: 'AC1' })).toThrow('TWILIO_AUTH_TOKEN, TWILIO_FROM');
    expect(() => validateEnv({ ...example, WHATSAPP_DRIVER: 'meta', WHATSAPP_PHONE_NUMBER_ID: '5' })).toThrow('WHATSAPP_ACCESS_TOKEN');
    expect(() => validateEnv({ ...example, SMS_DRIVER: 'dialog' })).toThrow('SMS_DRIVER');
  });

  describe('on Vercel (VERCEL=1)', () => {
    const vercel = { ...production, VERCEL: '1', STORAGE_DRIVER: 'database', CRON_SECRET: 'c'.repeat(20), REDIS_URL: '', JOBS_ENABLED: '', BACKUP_ENCRYPTION_KEY: '' };

    it('runs without Redis, BullMQ or a backup key, with files in the database', () => {
      expect(validateEnv(vercel)).toMatchObject({ PLATFORM: 'vercel', REDIS_ENABLED: false, JOBS_ENABLED: false, STORAGE_DRIVER: 'database', BACKUP_ENCRYPTION_KEY: null });
    });

    it('refuses the local disk driver and a missing or short cron secret', () => {
      expect(() => validateEnv({ ...vercel, STORAGE_DRIVER: 'local' })).toThrow('STORAGE_DRIVER=database');
      expect(() => validateEnv({ ...vercel, CRON_SECRET: '' })).toThrow('CRON_SECRET');
      expect(() => validateEnv({ ...vercel, CRON_SECRET: 'short' })).toThrow('CRON_SECRET');
    });

    it('takes PUBLIC_API_URL from the address Vercel gives the deployment when it is not set', () => {
      const unset = { ...vercel, PUBLIC_API_URL: '', VERCEL_PROJECT_PRODUCTION_URL: 'rms-api.vercel.app', VERCEL_URL: 'rms-api-abc123.vercel.app' };
      expect(validateEnv({ ...unset, VERCEL_ENV: 'production' }).PUBLIC_API_URL).toBe('https://rms-api.vercel.app');
      expect(validateEnv({ ...unset, VERCEL_ENV: 'preview' }).PUBLIC_API_URL).toBe('https://rms-api-abc123.vercel.app');
      expect(validateEnv({ ...unset, VERCEL_ENV: 'production', PUBLIC_API_URL: 'https://api.rms.example.lk' }).PUBLIC_API_URL).toBe('https://api.rms.example.lk');
      expect(() => validateEnv({ ...vercel, PUBLIC_API_URL: '', VERCEL_URL: '' })).toThrow('PUBLIC_API_URL');
    });

    it('leaves a server deployment as it was', () => {
      expect(validateEnv(production)).toMatchObject({ PLATFORM: 'server', REDIS_ENABLED: true, JOBS_ENABLED: true, REFRESH_COOKIE_SAMESITE: 'lax' });
      expect(validateEnv({ ...example, REDIS_URL: 'off' }).REDIS_ENABLED).toBe(false);
      expect(() => validateEnv({ ...example, REFRESH_COOKIE_SAMESITE: 'strict' })).toThrow('REFRESH_COOKIE_SAMESITE');
    });
  });
});
