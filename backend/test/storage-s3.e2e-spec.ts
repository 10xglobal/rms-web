import type { NestExpressApplication } from '@nestjs/platform-express';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { readArchive } from '../src/backup/backup-archive';
import { BackupService, backupFileName } from '../src/backup/backup.service';
import { PasswordService } from '../src/auth/password.service';
import { S3ObjectStore, type StorageOptions } from '../src/files/object-store';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetTestData } from './utils/db';

/**
 * STORAGE_DRIVER=s3 against an S3 compatible server (adobe/s3mock from docker-compose.yml, or the
 * CI service). Uploads, signed downloads and backups must behave exactly like the local driver.
 */
const ENDPOINT = process.env.S3_TEST_ENDPOINT ?? 'http://localhost:9090';
const S3: StorageOptions = {
  STORAGE_DRIVER: 's3',
  LOCAL_STORAGE_DIR: './storage',
  S3_ENDPOINT: ENDPOINT,
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'rms-test',
  S3_ACCESS_KEY_ID: 'test',
  S3_SECRET_ACCESS_KEY: 'test-secret',
  S3_FORCE_PATH_STYLE: true,
};
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const BACKUP_KEY = 'e2e-backup-key-that-is-long-enough-1234';

describe('S3 file storage (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let http: TestAgent;
  let token: string;
  let propertyId: string;
  let scratch: string;
  const bucket = new S3ObjectStore(S3);
  const saved: Record<string, string | undefined> = {};

  function setEnv(values: Record<string, string>): void {
    for (const [key, value] of Object.entries(values)) {
      saved[key] = process.env[key];
      process.env[key] = value;
    }
  }

  beforeAll(async () => {
    await bucket.init().catch((error: Error) => {
      throw new Error(`${error.message} Start it with \`docker compose up -d\` (service s3) or set S3_TEST_ENDPOINT.`);
    });
    scratch = await mkdtemp(join(tmpdir(), 'rms-s3-e2e-'));
    // A stand in for pg_dump: the backup only needs some bytes for the database part here.
    const fakeDump = join(scratch, 'fake-pg-dump.js');
    await writeFile(fakeDump, "process.stdout.write('PGDMP fake dump for the storage test');\n");
    setEnv({
      STORAGE_DRIVER: 's3',
      S3_ENDPOINT: ENDPOINT,
      S3_REGION: S3.S3_REGION,
      S3_BUCKET: S3.S3_BUCKET,
      S3_ACCESS_KEY_ID: 'test',
      S3_SECRET_ACCESS_KEY: 'test-secret',
      S3_FORCE_PATH_STYLE: 'true',
      BACKUP_DIR: join(scratch, 'backups'),
      BACKUP_ENCRYPTION_KEY: BACKUP_KEY,
      BACKUP_PG_DUMP: `node ${fakeDump}`,
    });
    // The config module reads the environment when it loads, so load the app after setting it.
    const { createTestApp } = await import('./utils/app');
    app = await createTestApp();
    prisma = app.get(PrismaService);
    http = request(app.getHttpServer());
    await resetTestData(prisma);
    await bucket.removePrefix('');
    await prisma.billingSettings.create({ data: { id: 1 } });
    const property = await prisma.property.create({
      data: { name: 'Lakeview Residencies', address: '48/2 Kotte Road', city: 'Rajagiriya', district: 'Colombo', contactPhone: '+94 11 288 0044', contactEmail: 'office@example.lk' },
    });
    propertyId = property.id;
    const passwordHash = await app.get(PasswordService).hash('test-only-password');
    await prisma.user.create({ data: { name: 'Manager', email: 'manager@rms.test', role: 'MANAGER', passwordHash } });
    const login = await http.post('/api/v1/auth/login').send({ email: 'manager@rms.test', password: 'test-only-password' }).expect(200);
    token = (login.body as { accessToken: string }).accessToken;
  }, 90_000);

  afterAll(async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await bucket.removePrefix('').catch(() => undefined);
    await app?.close();
    if (scratch) await rm(scratch, { recursive: true, force: true });
  });

  it('stores an upload in the bucket and serves it back through the signed URL', async () => {
    const res = await http.post(`/api/v1/properties/${propertyId}/logo`).set('Authorization', `Bearer ${token}`).attach('file', PNG, 'logo.png').expect(200);
    const row = await prisma.file.findFirstOrThrow({ where: { name: 'logo.png' } });

    const objects = await bucket.list();
    expect(objects).toEqual([expect.objectContaining({ key: row.storageKey, size: PNG.length })]);
    expect(await bucket.get(row.storageKey)).toEqual(PNG);

    const url = new URL((res.body as { logo: { url: string } }).logo.url);
    const file = await http.get(`${url.pathname}${url.search}`).buffer(true).expect(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect(Buffer.from(file.body as Buffer)).toEqual(PNG);
  });

  it('prints the logo from the bucket on PDFs', async () => {
    // Every PDF uses the letterhead, and the logo is read through the same store.
    const { DocumentsService } = await import('../src/documents/documents.service');
    const pdf = await app.get(DocumentsService).pdf('Storage check', ['Line one']);
    expect(pdf.includes(Buffer.from('/Subtype /Image'))).toBe(true);
  });

  it('puts the bucket files in the nightly backup', async () => {
    const result = await app.get(BackupService).run('2026-12-18', new Date('2026-12-18T03:00:00+05:30'));
    expect(result).toMatchObject({ files: 1, file: backupFileName('2026-12-18') });

    const entries = new Map<string, Buffer>();
    await readArchive(join(scratch, 'backups', backupFileName('2026-12-18')), BACKUP_KEY, (name) => {
      const chunks: Buffer[] = [];
      return { write: (chunk) => chunks.push(chunk), end: () => void entries.set(name, Buffer.concat(chunks)) };
    });
    const row = await prisma.file.findFirstOrThrow({ where: { name: 'logo.png' } });
    expect(entries.get(`storage/${row.storageKey}`)).toEqual(PNG);
    const manifest = JSON.parse(entries.get('manifest.json')!.toString()) as { storage: { driver: string; files: number } };
    expect(manifest.storage).toMatchObject({ driver: 's3', files: 1 });
  });

  it('refuses to start against a bucket that does not exist', async () => {
    const missing = new S3ObjectStore({ ...S3, S3_BUCKET: 'no-such-bucket' });
    await expect(missing.init()).rejects.toThrow('File storage bucket "no-such-bucket" is not reachable');
  });
});
