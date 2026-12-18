import type { NestExpressApplication } from '@nestjs/platform-express';
import { FilesService } from '../src/files/files.service';
import { NotificationDispatcher } from '../src/notifications/dispatcher.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetTestData } from './utils/db';

/**
 * EMAIL_DRIVER=smtp against Mailpit (docker-compose.yml, or the CI service): a queued email with a
 * stored document is delivered over SMTP with the PDF attached, and an unreachable server leaves
 * the row queued for a retry.
 */
const MAILPIT = process.env.MAILPIT_TEST_URL ?? 'http://localhost:8025';
const SMTP_PORT = process.env.MAILPIT_SMTP_PORT ?? '1025';

interface MailpitSummary {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}
interface MailpitMessage {
  Text: string;
  From: { Address: string; Name: string };
  Attachments: { FileName: string; ContentType: string; Size: number; PartID: string }[];
}

async function mailpit<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${MAILPIT}/api/v1${path}`, init);
  if (!res.ok) throw new Error(`Mailpit ${path}: ${res.status}`);
  return (res.headers.get('content-type') ?? '').includes('json') ? ((await res.json()) as T) : (undefined as T);
}

describe('email over SMTP (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    await mailpit('/messages').catch((error: Error) => {
      throw new Error(`${error.message}. Start Mailpit with \`docker compose up -d\` (service mailpit) or set MAILPIT_TEST_URL.`);
    });
    for (const [key, value] of Object.entries({
      EMAIL_DRIVER: 'smtp',
      SMTP_HOST: 'localhost',
      SMTP_PORT,
      SMTP_SECURE: 'false',
      EMAIL_FROM: 'Lakeview Residencies <no-reply@lakeview.test>',
    })) {
      saved[key] = process.env[key];
      process.env[key] = value;
    }
    const { createTestApp } = await import('./utils/app');
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await resetTestData(prisma);
    await mailpit('/messages', { method: 'DELETE' });
  }, 60_000);

  afterAll(async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await app?.close();
  });

  it('delivers a queued email with its stored PDF attached', async () => {
    const pdf = Buffer.from('%PDF-1.4\n% statement for the SMTP test\n%%EOF\n');
    const file = await app.get(FilesService).storeBytes(prisma, pdf, 'statement-A-101-2026-11.pdf', 'application/pdf', null);
    const row = await prisma.notification.create({
      data: {
        channel: 'EMAIL',
        event: 'MONTHLY_STATEMENT',
        recipient: 'tenant@lakeview.test',
        subject: 'Your account statement',
        body: 'Dear Amaya, your statement for unit A-101 is attached.',
        attachmentFileId: file.id,
      },
    });

    await app.get(NotificationDispatcher).flush();

    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'DELIVERED', attempts: 1, failureReason: null });
    const list = await mailpit<{ messages: MailpitSummary[] }>('/messages');
    expect(list.messages).toHaveLength(1);
    expect(list.messages[0]).toMatchObject({ Subject: 'Your account statement', To: [{ Address: 'tenant@lakeview.test' }] });
    const message = await mailpit<MailpitMessage>(`/message/${list.messages[0].ID}`);
    expect(message.From).toMatchObject({ Address: 'no-reply@lakeview.test', Name: 'Lakeview Residencies' });
    expect(message.Text.trim()).toBe('Dear Amaya, your statement for unit A-101 is attached.');
    expect(message.Attachments).toEqual([expect.objectContaining({ FileName: 'statement-A-101-2026-11.pdf', ContentType: 'application/pdf', Size: pdf.length })]);
    const bytes = Buffer.from(await (await fetch(`${MAILPIT}/api/v1/message/${list.messages[0].ID}/part/${message.Attachments[0].PartID}`)).arrayBuffer());
    expect(bytes).toEqual(pdf);
  });

  it('keeps the email queued with the reason when the SMTP server cannot be reached', async () => {
    const { MailService } = await import('../src/notifications/mail.service');
    const { ConfigService } = await import('@nestjs/config');
    const config = app.get(ConfigService);
    // A second MailService pointed at a closed port, swapped in for this one send.
    const offline = new MailService({
      get: (key: string): unknown => (key === 'SMTP_PORT' ? 1 : config.get<unknown>(key)),
    } as unknown as ConstructorParameters<typeof MailService>[0]);
    const dispatcher = app.get(NotificationDispatcher);
    const mail = (dispatcher as unknown as { mail: unknown }).mail;
    (dispatcher as unknown as { mail: unknown }).mail = offline;
    try {
      const row = await prisma.notification.create({
        data: { channel: 'EMAIL', event: 'RECEIPT_ISSUED', recipient: 'tenant@lakeview.test', subject: 'Receipt', body: 'Thank you.' },
      });
      await dispatcher.flush();
      const after = await prisma.notification.findUniqueOrThrow({ where: { id: row.id } });
      expect(after).toMatchObject({ status: 'QUEUED', attempts: 1 });
      expect(after.failureReason).toBeTruthy();
    } finally {
      (dispatcher as unknown as { mail: unknown }).mail = mail;
    }
  }, 30_000);
});
