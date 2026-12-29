import type { NestExpressApplication } from '@nestjs/platform-express';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { NotificationDispatcher } from '../src/notifications/dispatcher.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetTestData } from './utils/db';

/**
 * SMS (Notify.lk) and WhatsApp (Meta) through the real dispatcher, against a local stand in for both
 * providers: accepted messages become SENT, a wrong number fails at once, an outage is retried.
 */
describe('SMS and WhatsApp delivery (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let server: Server;
  const requests: { path: string; body: string }[] = [];
  let down = false;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        requests.push({ path: req.url ?? '', body });
        res.setHeader('Content-Type', 'application/json');
        if (down) {
          res.writeHead(503).end('{"message":"maintenance"}');
        } else if (req.url?.startsWith('/notify')) {
          res.end(JSON.stringify({ status: 'success', data: 'Sent' }));
        } else {
          res.end(JSON.stringify({ messages: [{ id: 'wamid.e2e' }] }));
        }
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const [key, value] of Object.entries({
      SMS_DRIVER: 'notifylk',
      NOTIFYLK_BASE_URL: `${base}/notify`,
      NOTIFYLK_USER_ID: '1',
      NOTIFYLK_API_KEY: 'key',
      NOTIFYLK_SENDER_ID: 'Lakeview',
      WHATSAPP_DRIVER: 'meta',
      WHATSAPP_BASE_URL: `${base}/meta`,
      WHATSAPP_PHONE_NUMBER_ID: '555',
      WHATSAPP_ACCESS_TOKEN: 'token',
    })) {
      saved[key] = process.env[key];
      process.env[key] = value;
    }
    const { createTestApp } = await import('./utils/app');
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await resetTestData(prisma);
  }, 60_000);

  afterAll(async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await app?.close();
    await new Promise<void>((done) => server.close(() => done()));
  });

  const queue = (channel: 'SMS' | 'WHATSAPP', recipient: string) =>
    prisma.notification.create({ data: { channel, event: 'PAYMENT_REMINDER', recipient, subject: 'Rent reminder', body: 'Rent of Rs. 125,000.00 is due on 05 Jan 2027.' } });

  it('hands SMS and WhatsApp messages to the providers and marks them SENT', async () => {
    const sms = await queue('SMS', '+94 77 123 4567');
    const wa = await queue('WHATSAPP', '077 123 4567');
    await app.get(NotificationDispatcher).flush();

    for (const id of [sms.id, wa.id]) {
      expect(await prisma.notification.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SENT', attempts: 1, failureReason: null });
    }
    expect(requests.map((r) => r.path).sort()).toEqual(['/meta/v21.0/555/messages', '/notify/send']);
    expect(new URLSearchParams(requests.find((r) => r.path === '/notify/send')!.body).get('to')).toBe('94771234567');
  });

  it('fails a wrong number at once, without retries', async () => {
    const row = await queue('SMS', 'not a phone');
    await app.get(NotificationDispatcher).flush();
    const after = await prisma.notification.findUniqueOrThrow({ where: { id: row.id } });
    expect(after).toMatchObject({ status: 'FAILED', attempts: 1, failureReason: 'Not a valid phone number: not a phone' });
  });

  it('keeps a message queued while the provider is down, then sends it', async () => {
    down = true;
    const row = await queue('SMS', '0771234567');
    const dispatcher = app.get(NotificationDispatcher);
    await dispatcher.flush();
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'QUEUED', attempts: 1 });
    down = false;
    await dispatcher.flush();
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'SENT', attempts: 2, failureReason: null });
  });
});
