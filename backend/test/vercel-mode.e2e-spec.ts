import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { PasswordService } from '../src/auth/password.service';
import { DatabaseObjectStore } from '../src/files/object-store';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetTestData } from './utils/db';

/**
 * The app as Vercel runs it (docs/deploy-vercel.md): VERCEL=1, files in Postgres, no Redis and no
 * BullMQ, the nightly and morning batches started by Vercel Cron with the CRON_SECRET bearer.
 */
const CRON_SECRET = 'e2e-cron-secret-long-enough';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('Vercel mode (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let http: TestAgent;
  let token: string;
  let propertyId: string;
  const saved: Record<string, string | undefined> = {};

  function setEnv(values: Record<string, string | undefined>): void {
    for (const [key, value] of Object.entries(values)) {
      saved[key] = process.env[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }

  beforeAll(async () => {
    setEnv({
      VERCEL: '1',
      STORAGE_DRIVER: 'database',
      CRON_SECRET,
      // Empty rather than unset: the .env file would fill an unset key, Vercel has none of it.
      REDIS_URL: '',
      JOBS_ENABLED: '',
      REFRESH_COOKIE_SAMESITE: 'none',
    });
    // The config module reads the environment when it loads, so load the app after setting it.
    const { createTestApp } = await import('./utils/app');
    app = await createTestApp();
    prisma = app.get(PrismaService);
    http = request(app.getHttpServer());
    await resetTestData(prisma);
    await prisma.billingSettings.create({ data: { id: 1 } });
    const property = await prisma.property.create({
      data: { name: 'Lakeview Residencies', address: '48/2 Kotte Road', city: 'Rajagiriya', district: 'Colombo', contactPhone: '+94 11 288 0044', contactEmail: 'office@example.lk' },
    });
    propertyId = property.id;
    const passwordHash = await app.get(PasswordService).hash('test-only-password');
    await prisma.user.create({ data: { name: 'Manager', email: 'manager@rms.test', role: 'MANAGER', passwordHash } });
    const login = await http.post('/api/v1/auth/login').send({ email: 'manager@rms.test', password: 'test-only-password' }).expect(200);
    token = (login.body as { accessToken: string }).accessToken;
    // A frontend on another *.vercel.app site can only send the refresh cookie with SameSite=None.
    const cookie = String(([] as string[]).concat(login.headers['set-cookie'] ?? [])[0]);
    expect(cookie).toContain('SameSite=None');
    expect(cookie).toContain('Secure');
  }, 90_000);

  afterAll(async () => {
    await app?.close();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('keeps uploads in the database and serves them back through the signed URL', async () => {
    const res = await http.post(`/api/v1/properties/${propertyId}/logo`).set('Authorization', `Bearer ${token}`).attach('file', PNG, 'logo.png').expect(200);
    const row = await prisma.file.findFirstOrThrow({ where: { name: 'logo.png' } });
    const blob = await prisma.storedBlob.findUniqueOrThrow({ where: { key: row.storageKey } });
    expect(blob).toMatchObject({ size: PNG.length, contentType: 'image/png' });

    const url = new URL((res.body as { logo: { url: string } }).logo.url);
    const file = await http.get(`${url.pathname}${url.search}`).buffer(true).expect(200);
    expect(Buffer.from(file.body as Buffer)).toEqual(PNG);
  });

  it('lists, overwrites and removes database objects like the other drivers', async () => {
    const store = new DatabaseObjectStore(prisma);
    await store.put('seed/a.txt', Buffer.from('one'), 'text/plain');
    await store.put('seed/a.txt', Buffer.from('two!'), 'text/plain');
    await store.put('seed/b.txt', Buffer.from('three'));
    expect((await store.list('seed/')).map((o) => [o.key, o.size])).toEqual([['seed/a.txt', 4], ['seed/b.txt', 5]]);
    expect((await store.get('seed/a.txt')).toString()).toBe('two!');
    expect(await store.removePrefix('seed/')).toBe(2);
    await expect(store.get('seed/a.txt')).rejects.toThrow('Stored object not found');
  });

  it('reports Redis as off in the health check', async () => {
    const res = await http.get('/api/v1/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up', redis: 'off' });
  });

  it('refuses cron calls without the secret', async () => {
    await http.get('/api/v1/cron/nightly').expect(401);
    await http.get('/api/v1/cron/nightly').set('Authorization', 'Bearer wrong-secret').expect(401);
    await http.get('/api/v1/cron/weekly').set('Authorization', `Bearer ${CRON_SECRET}`).expect(404);
  });

  it('runs the nightly batch in order, with the monthly jobs on the 1st, and records each run', async () => {
    const res = await http.get('/api/v1/cron/nightly?date=2027-01-01').set('Authorization', `Bearer ${CRON_SECRET}`).expect(200);
    const body = res.body as { results: { name: string; skipped: boolean }[]; failed: unknown[] };
    expect(body.failed).toEqual([]);
    expect(body.results.map((r) => r.name)).toEqual([
      'sync-statuses',
      'generate-invoices',
      'accrue-penalties',
      'rent-revision',
      'recurring-expenses',
      'monthly-statements',
    ]);
    const runs = await prisma.jobRun.findMany({ where: { runDate: new Date('2027-01-01') }, select: { name: true, status: true } });
    expect(runs).toHaveLength(6);
    expect(runs.every((r) => r.status === 'SUCCEEDED')).toBe(true);

    // A second call the same day skips what already succeeded, like a retried server job.
    const again = await http.get('/api/v1/cron/nightly?date=2027-01-01').set('Authorization', `Bearer ${CRON_SECRET}`).expect(200);
    expect((again.body as { results: { skipped: boolean }[] }).results.every((r) => r.skipped)).toBe(true);
  });

  it('runs the morning batch without the monthly jobs on other days', async () => {
    const res = await http.get('/api/v1/cron/morning?date=2027-01-02').set('Authorization', `Bearer ${CRON_SECRET}`).expect(200);
    expect((res.body as { results: { name: string }[] }).results.map((r) => r.name)).toEqual(['lease-expiry-alerts', 'payment-reminders']);
  });
});
