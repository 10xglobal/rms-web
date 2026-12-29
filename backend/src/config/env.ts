/**
 * Environment variables, validated once at boot. Anything missing or malformed stops the app
 * with a clear message instead of failing later at first use.
 */
export interface Env {
  NODE_ENV: 'development' | 'test' | 'production';
  /** `vercel` when running as a Vercel Function (Vercel sets VERCEL=1), otherwise `server`. */
  PLATFORM: 'server' | 'vercel';
  PORT: number;
  DATABASE_URL: string;
  REDIS_URL: string;
  /** False with REDIS_URL=off, and by default on Vercel, where the jobs run from Vercel Cron. */
  REDIS_ENABLED: boolean;
  FRONTEND_ORIGIN: string[];
  PUBLIC_API_URL: string;
  TRUST_PROXY_HOPS: number;
  JWT_ACCESS_SECRET: string;
  JWT_ACCESS_TTL_SECONDS: number;
  REFRESH_TTL_DAYS: number;
  REFRESH_TTL_REMEMBER_DAYS: number;
  /** `none` when the frontend is on another site than the API (two *.vercel.app projects). */
  REFRESH_COOKIE_SAMESITE: 'lax' | 'none';
  /** Requests per minute per IP on the public auth endpoints (login, forgot, reset, set password). */
  AUTH_RATE_LIMIT_PER_MINUTE: number;
  /** Requests per minute per IP on every other endpoint (health is exempt). */
  API_RATE_LIMIT_PER_MINUTE: number;
  /** Folder for the nightly encrypted backups. */
  BACKUP_DIR: string;
  BACKUP_RETENTION_DAYS: number;
  /** Passphrase for the backup encryption. Required in production. */
  BACKUP_ENCRYPTION_KEY: string | null;
  /** pg_dump command, with any prefix (for example `docker exec rms-postgres-1 pg_dump`). */
  BACKUP_PG_DUMP: string;
  /** Database URL as pg_dump sees it, when that differs from DATABASE_URL. */
  BACKUP_DATABASE_URL: string | null;
  FILE_URL_SECRET: string;
  FILE_URL_TTL_SECONDS: number;
  STORAGE_DRIVER: 'local' | 's3' | 'database';
  LOCAL_STORAGE_DIR: string;
  S3_ENDPOINT: string | null;
  S3_REGION: string;
  S3_BUCKET: string;
  S3_ACCESS_KEY_ID: string | null;
  S3_SECRET_ACCESS_KEY: string | null;
  S3_FORCE_PATH_STYLE: boolean;
  EMAIL_DRIVER: 'log' | 'smtp';
  SMTP_HOST: string | null;
  SMTP_PORT: number;
  /** true for implicit TLS (port 465). STARTTLS on 587 is negotiated automatically. */
  SMTP_SECURE: boolean;
  SMTP_USER: string | null;
  SMTP_PASSWORD: string | null;
  EMAIL_FROM: string;
  SMS_DRIVER: 'log' | 'notifylk' | 'twilio';
  NOTIFYLK_BASE_URL: string;
  NOTIFYLK_USER_ID: string | null;
  NOTIFYLK_API_KEY: string | null;
  NOTIFYLK_SENDER_ID: string;
  TWILIO_BASE_URL: string;
  TWILIO_ACCOUNT_SID: string | null;
  TWILIO_AUTH_TOKEN: string | null;
  /** A Twilio number (+1...) or an approved alphanumeric sender. */
  TWILIO_FROM: string | null;
  WHATSAPP_DRIVER: 'log' | 'meta';
  WHATSAPP_BASE_URL: string;
  WHATSAPP_API_VERSION: string;
  WHATSAPP_PHONE_NUMBER_ID: string | null;
  WHATSAPP_ACCESS_TOKEN: string | null;
  /** The approved message template every WhatsApp message is sent as, with the text as {{1}}. */
  WHATSAPP_TEMPLATE: string;
  WHATSAPP_TEMPLATE_LANGUAGE: string;
  /** Development only: freezes the business clock. */
  CLOCK_NOW: string | null;
  /** Runs the scheduled jobs (BullMQ on Redis). Off in tests, one off CLI runs and on Vercel. */
  JOBS_ENABLED: boolean;
  /** Bearer token Vercel Cron sends to /api/v1/cron/*. Required on Vercel, 16 characters or more. */
  CRON_SECRET: string | null;
  /** Serves the OpenAPI docs at /api/docs. Off in production unless asked for. */
  API_DOCS_ENABLED: boolean;
}

type Raw = Record<string, unknown>;

function str(raw: Raw, key: string, fallback?: string): string {
  const value = raw[key];
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing environment variable ${key}`);
}

function optional(raw: Raw, key: string): string | null {
  const value = raw[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function int(raw: Raw, key: string, fallback: number, min = 0): number {
  const text = optional(raw, key);
  if (text === null) return fallback;
  const value = Number(text);
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`Environment variable ${key} must be an integer of at least ${min}`);
  }
  return value;
}

function oneOf<T extends string>(raw: Raw, key: string, allowed: readonly T[], fallback: T): T {
  const value = optional(raw, key) ?? fallback;
  if (!(allowed as readonly string[]).includes(value)) {
    throw new Error(`Environment variable ${key} must be one of ${allowed.join(', ')}`);
  }
  return value as T;
}

function secret(raw: Raw, key: string, nodeEnv: Env['NODE_ENV']): string {
  const value = str(raw, key);
  if (nodeEnv === 'production' && (value.length < 32 || value.startsWith('change-me'))) {
    throw new Error(`Environment variable ${key} must be a random string of 32 or more characters`);
  }
  return value;
}

function backupKey(raw: Raw, nodeEnv: Env['NODE_ENV'], platform: Env['PLATFORM']): string | null {
  const value = optional(raw, 'BACKUP_ENCRYPTION_KEY');
  // Vercel has no pg_dump and no disk, so the backup job never runs there (the database host keeps the backups).
  if (platform === 'vercel' && !value) return null;
  if (nodeEnv === 'production' && (!value || value.length < 32 || value.startsWith('change-me'))) {
    throw new Error(
      'Environment variable BACKUP_ENCRYPTION_KEY must be a random string of 32 or more characters',
    );
  }
  return value;
}

/**
 * The storage settings on their own, so the seed and the backup tools (which run without the
 * API's secrets) read them exactly like the API does.
 */
export function storageOptions(
  raw: Raw,
): Pick<
  Env,
  | 'STORAGE_DRIVER'
  | 'LOCAL_STORAGE_DIR'
  | 'S3_ENDPOINT'
  | 'S3_REGION'
  | 'S3_BUCKET'
  | 'S3_ACCESS_KEY_ID'
  | 'S3_SECRET_ACCESS_KEY'
  | 'S3_FORCE_PATH_STYLE'
> {
  const options = {
    STORAGE_DRIVER: oneOf(raw, 'STORAGE_DRIVER', ['local', 's3', 'database'], 'local'),
    LOCAL_STORAGE_DIR: str(raw, 'LOCAL_STORAGE_DIR', './storage'),
    S3_ENDPOINT: optional(raw, 'S3_ENDPOINT'),
    S3_REGION: str(raw, 'S3_REGION', 'us-east-1'),
    S3_BUCKET: str(raw, 'S3_BUCKET', 'rms'),
    S3_ACCESS_KEY_ID: optional(raw, 'S3_ACCESS_KEY_ID'),
    S3_SECRET_ACCESS_KEY: optional(raw, 'S3_SECRET_ACCESS_KEY'),
    S3_FORCE_PATH_STYLE: optional(raw, 'S3_FORCE_PATH_STYLE') === 'true',
  };
  if (options.STORAGE_DRIVER === 's3' && !options.S3_BUCKET.trim())
    throw new Error('S3_BUCKET is required when STORAGE_DRIVER=s3');
  if (
    options.STORAGE_DRIVER === 's3' &&
    Boolean(options.S3_ACCESS_KEY_ID) !== Boolean(options.S3_SECRET_ACCESS_KEY)
  ) {
    throw new Error(
      'Set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither to use the default AWS credentials',
    );
  }
  return options;
}

/** Email delivery settings (D11). SMTP covers Resend, Amazon SES, Gmail and Mailpit alike. */
function smtpOptions(
  raw: Raw,
): Pick<
  Env,
  'EMAIL_DRIVER' | 'SMTP_HOST' | 'SMTP_PORT' | 'SMTP_SECURE' | 'SMTP_USER' | 'SMTP_PASSWORD'
> {
  const options = {
    EMAIL_DRIVER: oneOf(raw, 'EMAIL_DRIVER', ['log', 'smtp'], 'log'),
    SMTP_HOST: optional(raw, 'SMTP_HOST'),
    SMTP_PORT: int(raw, 'SMTP_PORT', 587, 1),
    SMTP_SECURE: optional(raw, 'SMTP_SECURE') === 'true',
    SMTP_USER: optional(raw, 'SMTP_USER'),
    SMTP_PASSWORD: optional(raw, 'SMTP_PASSWORD'),
  };
  if (options.EMAIL_DRIVER === 'smtp' && !options.SMTP_HOST)
    throw new Error('SMTP_HOST is required when EMAIL_DRIVER=smtp');
  if (Boolean(options.SMTP_USER) !== Boolean(options.SMTP_PASSWORD)) {
    throw new Error('Set both SMTP_USER and SMTP_PASSWORD, or neither for a server without login');
  }
  return options;
}

type TextKeys =
  | 'SMS_DRIVER'
  | 'NOTIFYLK_BASE_URL'
  | 'NOTIFYLK_USER_ID'
  | 'NOTIFYLK_API_KEY'
  | 'NOTIFYLK_SENDER_ID'
  | 'TWILIO_BASE_URL'
  | 'TWILIO_ACCOUNT_SID'
  | 'TWILIO_AUTH_TOKEN'
  | 'TWILIO_FROM'
  | 'WHATSAPP_DRIVER'
  | 'WHATSAPP_BASE_URL'
  | 'WHATSAPP_API_VERSION'
  | 'WHATSAPP_PHONE_NUMBER_ID'
  | 'WHATSAPP_ACCESS_TOKEN'
  | 'WHATSAPP_TEMPLATE'
  | 'WHATSAPP_TEMPLATE_LANGUAGE';

/** SMS and WhatsApp providers (D11). A driver without its credentials refuses to start. */
function textOptions(raw: Raw): Pick<Env, TextKeys> {
  const o = {
    SMS_DRIVER: oneOf(raw, 'SMS_DRIVER', ['log', 'notifylk', 'twilio'], 'log'),
    NOTIFYLK_BASE_URL: str(raw, 'NOTIFYLK_BASE_URL', 'https://app.notify.lk/api/v1').replace(
      /\/$/,
      '',
    ),
    NOTIFYLK_USER_ID: optional(raw, 'NOTIFYLK_USER_ID'),
    NOTIFYLK_API_KEY: optional(raw, 'NOTIFYLK_API_KEY'),
    NOTIFYLK_SENDER_ID: str(raw, 'NOTIFYLK_SENDER_ID', 'NotifyDEMO'),
    TWILIO_BASE_URL: str(raw, 'TWILIO_BASE_URL', 'https://api.twilio.com').replace(/\/$/, ''),
    TWILIO_ACCOUNT_SID: optional(raw, 'TWILIO_ACCOUNT_SID'),
    TWILIO_AUTH_TOKEN: optional(raw, 'TWILIO_AUTH_TOKEN'),
    TWILIO_FROM: optional(raw, 'TWILIO_FROM'),
    WHATSAPP_DRIVER: oneOf(raw, 'WHATSAPP_DRIVER', ['log', 'meta'], 'log'),
    WHATSAPP_BASE_URL: str(raw, 'WHATSAPP_BASE_URL', 'https://graph.facebook.com').replace(
      /\/$/,
      '',
    ),
    WHATSAPP_API_VERSION: str(raw, 'WHATSAPP_API_VERSION', 'v21.0'),
    WHATSAPP_PHONE_NUMBER_ID: optional(raw, 'WHATSAPP_PHONE_NUMBER_ID'),
    WHATSAPP_ACCESS_TOKEN: optional(raw, 'WHATSAPP_ACCESS_TOKEN'),
    WHATSAPP_TEMPLATE: str(raw, 'WHATSAPP_TEMPLATE', 'rms_notification'),
    WHATSAPP_TEMPLATE_LANGUAGE: str(raw, 'WHATSAPP_TEMPLATE_LANGUAGE', 'en'),
  };
  const need = (driver: string, keys: (keyof typeof o)[]) => {
    const missing = keys.filter((key) => !o[key]);
    if (missing.length) throw new Error(`${driver} needs ${missing.join(', ')}`);
  };
  if (o.SMS_DRIVER === 'notifylk')
    need('SMS_DRIVER=notifylk', ['NOTIFYLK_USER_ID', 'NOTIFYLK_API_KEY', 'NOTIFYLK_SENDER_ID']);
  if (o.SMS_DRIVER === 'twilio')
    need('SMS_DRIVER=twilio', ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM']);
  if (o.WHATSAPP_DRIVER === 'meta')
    need('WHATSAPP_DRIVER=meta', [
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_TEMPLATE',
    ]);
  return o;
}

/**
 * The address phones and browsers use to reach the API: photo, file and notice links are built on
 * it. Production never falls back to localhost, because those links would then point at the
 * viewer's own device (QA-13). On Vercel an unset value uses the address Vercel gives the
 * deployment: the production domain in production, the deployment's own address in a preview.
 */
function publicApiUrl(raw: Raw, nodeEnv: Env['NODE_ENV'], platform: Env['PLATFORM']): string {
  let value = optional(raw, 'PUBLIC_API_URL');
  if (value === null && platform === 'vercel') {
    const host =
      optional(raw, 'VERCEL_ENV') === 'production'
        ? (optional(raw, 'VERCEL_PROJECT_PRODUCTION_URL') ?? optional(raw, 'VERCEL_URL'))
        : optional(raw, 'VERCEL_URL');
    if (host !== null) value = `https://${host}`;
  }
  if (value === null) {
    if (nodeEnv === 'production') {
      throw new Error('PUBLIC_API_URL must be set in production: the address phones and browsers use to reach the API');
    }
    value = 'http://localhost:4000';
  }
  if (!/^https?:\/\/[^\s/]+/.test(value)) {
    throw new Error('PUBLIC_API_URL must start with http:// or https://');
  }
  return value.replace(/\/+$/, '');
}

/** Vercel Cron and the serverless runtime (docs/deploy-vercel.md). */
function platformOptions(raw: Raw, PLATFORM: Env['PLATFORM'], storageDriver: Env['STORAGE_DRIVER']) {
  const redisUrl = optional(raw, 'REDIS_URL');
  const CRON_SECRET = optional(raw, 'CRON_SECRET');
  if (PLATFORM === 'vercel') {
    if (storageDriver === 'local') {
      throw new Error('Vercel has no writable disk: set STORAGE_DRIVER=database (or s3)');
    }
    if (!CRON_SECRET || CRON_SECRET.length < 16) {
      throw new Error('CRON_SECRET must be a random string of 16 or more characters on Vercel');
    }
  }
  return {
    REDIS_URL: redisUrl ?? 'redis://localhost:6379',
    REDIS_ENABLED: redisUrl === null ? PLATFORM === 'server' : redisUrl !== 'off',
    CRON_SECRET,
  };
}

export function validateEnv(raw: Raw): Env {
  const NODE_ENV = oneOf(raw, 'NODE_ENV', ['development', 'test', 'production'], 'development');
  const PLATFORM: Env['PLATFORM'] = optional(raw, 'VERCEL') === '1' ? 'vercel' : 'server';
  const storage = storageOptions(raw);
  const clockNow = optional(raw, 'CLOCK_NOW');
  if (clockNow !== null && NODE_ENV === 'production') {
    throw new Error('CLOCK_NOW must not be set in production');
  }
  return {
    NODE_ENV,
    PLATFORM,
    PORT: int(raw, 'PORT', 4000, 1),
    DATABASE_URL: str(raw, 'DATABASE_URL'),
    ...platformOptions(raw, PLATFORM, storage.STORAGE_DRIVER),
    FRONTEND_ORIGIN: str(raw, 'FRONTEND_ORIGIN', 'http://localhost:3000')
      .split(',')
      .map((origin) => origin.trim().replace(/\/$/, ''))
      .filter(Boolean),
    PUBLIC_API_URL: publicApiUrl(raw, NODE_ENV, PLATFORM),
    TRUST_PROXY_HOPS: int(raw, 'TRUST_PROXY_HOPS', 0),
    JWT_ACCESS_SECRET: secret(raw, 'JWT_ACCESS_SECRET', NODE_ENV),
    JWT_ACCESS_TTL_SECONDS: int(raw, 'JWT_ACCESS_TTL_SECONDS', 900, 60),
    REFRESH_TTL_DAYS: int(raw, 'REFRESH_TTL_DAYS', 1, 1),
    REFRESH_TTL_REMEMBER_DAYS: int(raw, 'REFRESH_TTL_REMEMBER_DAYS', 30, 1),
    REFRESH_COOKIE_SAMESITE: oneOf(raw, 'REFRESH_COOKIE_SAMESITE', ['lax', 'none'], 'lax'),
    AUTH_RATE_LIMIT_PER_MINUTE: int(raw, 'AUTH_RATE_LIMIT_PER_MINUTE', 20, 1),
    API_RATE_LIMIT_PER_MINUTE: int(raw, 'API_RATE_LIMIT_PER_MINUTE', 600, 1),
    API_DOCS_ENABLED:
      (optional(raw, 'API_DOCS_ENABLED') ?? (NODE_ENV === 'production' ? 'false' : 'true')) ===
      'true',
    BACKUP_DIR: str(raw, 'BACKUP_DIR', './backups'),
    BACKUP_RETENTION_DAYS: int(raw, 'BACKUP_RETENTION_DAYS', 30, 1),
    BACKUP_ENCRYPTION_KEY: backupKey(raw, NODE_ENV, PLATFORM),
    BACKUP_PG_DUMP: str(raw, 'BACKUP_PG_DUMP', 'pg_dump'),
    BACKUP_DATABASE_URL: optional(raw, 'BACKUP_DATABASE_URL'),
    FILE_URL_SECRET: secret(raw, 'FILE_URL_SECRET', NODE_ENV),
    FILE_URL_TTL_SECONDS: int(raw, 'FILE_URL_TTL_SECONDS', 900, 60),
    ...storage,
    ...smtpOptions(raw),
    EMAIL_FROM: str(raw, 'EMAIL_FROM', 'RMS <no-reply@example.com>'),
    ...textOptions(raw),
    CLOCK_NOW: clockNow,
    JOBS_ENABLED:
      (optional(raw, 'JOBS_ENABLED') ?? (NODE_ENV === 'test' || PLATFORM === 'vercel' ? 'false' : 'true')) ===
      'true',
  };
}
