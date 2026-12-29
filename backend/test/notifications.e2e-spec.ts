import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Notification as NotificationRow, Role } from '@prisma/client';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { TEMPLATES, TEXT_TEMPLATES } from '../prisma/seed/catalog';
import { PasswordService } from '../src/auth/password.service';
import { ClockService } from '../src/common/time/clock.service';
import type { Notification, NotificationTemplate, Paginated } from '../src/contract/types';
import { NotificationDispatcher } from '../src/notifications/dispatcher.service';
import { MailService } from '../src/notifications/mail.service';
import { Notifier } from '../src/notifications/notifier';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { resetTestData } from './utils/db';

const PASSWORD = 'test-only-password';

/**
 * Notifications (handover 3.11 and 7): the sender, channel preferences with the critical email
 * exception (D10), in app inboxes, templates with preview, reminders, expiry alerts and retries.
 */
describe('notifications (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let clock: ClockService;
  let notifier: Notifier;
  let dispatcher: NotificationDispatcher;
  let http: TestAgent;
  const tokens: Partial<Record<Role | 'OTHER_TENANT', string>> = {};
  const users: Partial<Record<Role, string>> = {};
  let leaseA: string;
  let tenantA: string;
  let tenantB: string;

  const as = (role: Role | 'OTHER_TENANT') => ({ Authorization: `Bearer ${tokens[role]}` });
  const at = (moment: string) => clock.freeze(moment);
  const flush = async () => {
    await dispatcher.flush();
    await dispatcher.flush();
  };
  const list = async (role: Role | 'OTHER_TENANT', query = '') =>
    (await http.get(`/api/v1/notifications${query}`).set(as(role)).expect(200)).body as Paginated<Notification>;
  const rows = (where: Partial<NotificationRow>) => prisma.notification.findMany({ where, orderBy: [{ createdAt: 'asc' }, { channel: 'asc' }] });

  async function makeUser(email: string, role: Role, tenantId: string | null = null): Promise<string> {
    const passwordHash = await app.get(PasswordService).hash(PASSWORD);
    const user = await prisma.user.create({ data: { name: email.split('@')[0], email, role, passwordHash, tenantId } });
    if (role !== 'TENANT') users[role] = user.id;
    const res = await http.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return (res.body as { accessToken: string }).accessToken;
  }

  async function makeLease(unitNo: string, idNumber: string, rentCents: number, endDate: string): Promise<{ leaseId: string; tenantId: string }> {
    const property = await prisma.property.findFirstOrThrow();
    const unit = await prisma.unit.create({
      data: { propertyId: property.id, unitNo, type: 'TWO_BED', floor: 1, sizeSqft: 900, bedrooms: 2, baseRent: rentCents / 100 },
    });
    const tenant = await prisma.tenant.create({
      data: {
        fullName: `Tenant ${unitNo}`,
        idType: 'NIC',
        idNumber,
        phone: '+94771234567',
        email: `${unitNo.toLowerCase()}@example.lk`,
        whatsapp: '+94779999999',
        emergencyName: 'X',
        emergencyPhone: '+94771234568',
        emergencyRelationship: 'Friend',
      },
    });
    const res = await http
      .post('/api/v1/leases')
      .set(as('MANAGER'))
      .send({ unitId: unit.id, tenantId: tenant.id, startDate: '2026-01-01', endDate, monthlyRentCents: rentCents, depositCents: rentCents * 3, dueDay: 5 })
      .expect(201);
    return { leaseId: (res.body as { id: string }).id, tenantId: tenant.id };
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    clock = app.get(ClockService);
    notifier = app.get(Notifier);
    dispatcher = app.get(NotificationDispatcher);
    http = request(app.getHttpServer());
    await resetTestData(prisma);
    await prisma.billingSettings.create({ data: { id: 1 } });
    await prisma.reminderSchedule.create({ data: { id: 1, overdueEveryDays: 7 } });
    // The SMS and WhatsApp templates are not seeded, but this suite adds them to cover every channel.
    await prisma.notificationTemplate.createMany({ data: [...TEMPLATES, ...TEXT_TEMPLATES].map((t) => ({ ...t, active: true })) });
    await prisma.property.create({
      data: { name: 'Lakeview Residencies', address: '48/2 Kotte Road', city: 'Rajagiriya', district: 'Colombo', contactPhone: '+94 11 288 0044', contactEmail: 'office@example.lk' },
    });
    for (const role of ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE'] as Role[]) {
      tokens[role] = await makeUser(`${role.toLowerCase()}@rms.test`, role);
    }
    at('2026-11-20T10:00:00+05:30');
    const a = await makeLease('E-101', '199012345681', 10_000_000, '2027-12-31');
    const b = await makeLease('E-102', '199012345682', 8_000_000, '2027-02-28');
    leaseA = a.leaseId;
    tenantA = a.tenantId;
    tenantB = b.tenantId;
    tokens.TENANT = await makeUser('a@tenant.test', 'TENANT', a.tenantId);
    tokens.OTHER_TENANT = await makeUser('b@tenant.test', 'TENANT', b.tenantId);
    at('2026-11-25T00:30:00+05:30');
    await http.post('/api/v1/invoices/generate').set(as('ACCOUNTANT')).send({ period: '2026-12' }).expect(200);
  });

  afterAll(async () => {
    clock.unfreeze();
    await app.close();
  });

  describe('templates', () => {
    it('lists the seeded templates with their variables, for SA, MG and AC only', async () => {
      const res = await http.get('/api/v1/notification-templates').set(as('ACCOUNTANT')).expect(200);
      const templates = res.body as NotificationTemplate[];
      expect(templates).toHaveLength(TEMPLATES.length + TEXT_TEMPLATES.length);
      const overdue = templates.find((t) => t.event === 'OVERDUE_NOTICE' && t.channel === 'EMAIL')!;
      expect(overdue.variables).toEqual(['unit_no', 'tenant_name', 'invoice_no', 'amount', 'due_date']);
      await http.get('/api/v1/notification-templates').set(as('TENANT')).expect(403);
      await http.get('/api/v1/notification-templates').set(as('MAINTENANCE')).expect(403);
    });

    it('previews unsaved text with a real tenant, human dates and blank unknown placeholders', async () => {
      const template = await prisma.notificationTemplate.findFirstOrThrow({ where: { event: 'PAYMENT_REMINDER', channel: 'SMS' } });
      const res = await http
        .post(`/api/v1/notification-templates/${template.id}/preview`)
        .set(as('MANAGER'))
        .send({ body: 'Hi {{ tenant_name }}, {{invoice_no}} of {{amount}} due {{due_date}}{{unknown}}.' })
        .expect(200);
      expect(res.body).toEqual({ subject: 'Rent reminder', body: expect.stringMatching(/^Hi Tenant E-10\d, INV-2026-\d{6} of Rs\. [\d,]+\.00 due 05 Dec 2026\.$/) });
      await http.post(`/api/v1/notification-templates/${template.id}/preview`).set(as('ACCOUNTANT')).send({}).expect(403);
    });

    it('updates a template (SA and MG), audits it, and rejects an empty body', async () => {
      const template = await prisma.notificationTemplate.findFirstOrThrow({ where: { event: 'MONTHLY_STATEMENT', channel: 'EMAIL' } });
      await http.patch(`/api/v1/notification-templates/${template.id}`).set(as('ACCOUNTANT')).send({ active: false }).expect(403);
      const bad = await http.patch(`/api/v1/notification-templates/${template.id}`).set(as('MANAGER')).send({ body: '' }).expect(422);
      expect(bad.body.errors.body).toBeDefined();
      const res = await http
        .patch(`/api/v1/notification-templates/${template.id}`)
        .set(as('MANAGER'))
        .send({ subject: 'Statement for {{unit_no}}', active: false })
        .expect(200);
      expect(res.body).toMatchObject({ subject: 'Statement for {{unit_no}}', active: false, variables: ['unit_no', 'tenant_name'] });
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { entity: 'NotificationTemplate', entityId: template.id } });
      expect(audit).toMatchObject({ action: 'UPDATE', before: expect.objectContaining({ active: true }), after: expect.objectContaining({ active: false }) });
    });
  });

  describe('sending', () => {
    it('sends RECEIPT_ISSUED on every channel with a template, email delivered by the dispatcher', async () => {
      at('2026-12-01T11:00:00+05:30');
      const res = await http
        .post('/api/v1/payments')
        .set(as('ACCOUNTANT'))
        .send({ leaseId: leaseA, amountCents: 4_000_000, method: 'CASH', allocationMode: 'AUTO' })
        .expect(201);
      const receipt = (res.body as { receipt: { id: string; number: string } }).receipt;
      await flush();
      const sent = await rows({ tenantId: tenantA, event: 'RECEIPT_ISSUED' });
      expect(sent.map((n) => [n.channel, n.status])).toEqual([
        ['EMAIL', 'DELIVERED'],
        ['IN_APP', 'SENT'],
      ]);
      expect(sent[0]).toMatchObject({ recipient: 'e-101@example.lk', subject: `Receipt ${receipt.number}`, relatedType: 'RECEIPT', relatedId: receipt.id, attempts: 1 });
      expect(sent[0].body).toBe(`Dear Tenant E-101, we received Rs. 40,000.00 for unit E-101. Receipt ${receipt.number} is attached. Thank you.`);
      expect(sent[1]).toMatchObject({ recipient: 'a@tenant.test', body: `We received Rs. 40,000.00. Receipt ${receipt.number} is ready to view.` });
      // QA-01: the email carries the same PDF as the receipt download.
      const mail = app.get(MailService).sent().find((m) => m.subject === `Receipt ${receipt.number}`);
      expect(mail?.attachments).toEqual([`receipt-${receipt.number}.pdf`]);
    });

    it('respects tenant preferences, but critical notices always go by email (D10)', async () => {
      await http.put('/api/v1/me/notification-preferences').set(as('OTHER_TENANT')).send({ email: false, sms: false, whatsapp: true }).expect(200);
      const off = await http
        .post('/api/v1/notifications/send')
        .set(as('ACCOUNTANT'))
        .send({ tenantId: tenantB, channel: 'EMAIL', event: 'RECEIPT_ISSUED' })
        .expect(422);
      expect(off.body.errors.channel).toEqual(['This tenant opted out of this channel']);
      await http.post('/api/v1/notifications/send').set(as('ACCOUNTANT')).send({ tenantId: tenantB, channel: 'SMS', event: 'OVERDUE_NOTICE' }).expect(422);

      const critical = await http
        .post('/api/v1/notifications/send')
        .set(as('MANAGER'))
        .send({ tenantId: tenantB, channel: 'EMAIL', event: 'OVERDUE_NOTICE' })
        .expect(201);
      expect(critical.body).toMatchObject({ channel: 'EMAIL', status: 'QUEUED', recipient: 'e-102@example.lk', subject: 'Overdue rent: unit E-102', userId: null });
      expect(critical.body.body).toMatch(/^Dear Tenant E-102, invoice INV-2026-\d{6} of Rs\. 80,000\.00 was due on 05 Dec 2026/);
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { entity: 'Notification', entityId: critical.body.id } });
      expect(audit.action).toBe('CREATE');
      await flush();
      expect((await prisma.notification.findUniqueOrThrow({ where: { id: critical.body.id } })).status).toBe('DELIVERED');
    });

    it('needs an active template or a body override, and only staff may send', async () => {
      const none = await http
        .post('/api/v1/notifications/send')
        .set(as('ACCOUNTANT'))
        .send({ tenantId: tenantA, channel: 'EMAIL', event: 'MONTHLY_STATEMENT' })
        .expect(422);
      expect(none.body.errors.event).toEqual(['Create or activate a template first']);
      const custom = await http
        .post('/api/v1/notifications/send')
        .set(as('ACCOUNTANT'))
        .send({ tenantId: tenantA, channel: 'EMAIL', event: 'MONTHLY_STATEMENT', body: 'Your statement is on its way.' })
        .expect(201);
      expect(custom.body).toMatchObject({ body: 'Your statement is on its way.', subject: '' });
      await http.post('/api/v1/notifications/send').set(as('TENANT')).send({ tenantId: tenantA, channel: 'EMAIL', event: 'OVERDUE_NOTICE' }).expect(403);
      await http.post('/api/v1/notifications/send').set(as('MAINTENANCE')).send({ tenantId: tenantA, channel: 'EMAIL', event: 'OVERDUE_NOTICE' }).expect(403);
      const invalid = await http.post('/api/v1/notifications/send').set(as('ACCOUNTANT')).send({ tenantId: 'x', channel: 'FAX', event: 'NOPE' }).expect(422);
      expect(Object.keys(invalid.body.errors as object).sort()).toEqual(['channel', 'event', 'tenantId']);
    });
  });

  describe('reminders and alerts (7.3)', () => {
    const remindersOn = async (date: string) => {
      at(`${date}T09:05:00+05:30`);
      return notifier.paymentReminders(prisma, date);
    };

    it('follows the schedule: 3 days before, on the due date, then overdue every 7 days', async () => {
      await prisma.notification.deleteMany({ where: { event: { in: ['PAYMENT_REMINDER', 'PAYMENT_DUE_TODAY', 'OVERDUE_NOTICE'] } } });
      await remindersOn('2026-12-01');
      expect(await prisma.notification.count({ where: { event: 'PAYMENT_REMINDER' } })).toBe(0);

      await remindersOn('2026-12-02');
      // Tenant A: every channel. Tenant B switched email and SMS off: WhatsApp and in app only.
      const reminders = await rows({ event: 'PAYMENT_REMINDER' });
      expect(reminders.filter((n) => n.tenantId === tenantA).map((n) => n.channel)).toEqual(['EMAIL', 'SMS', 'WHATSAPP', 'IN_APP']);
      expect(reminders.filter((n) => n.tenantId === tenantB).map((n) => n.channel)).toEqual(['WHATSAPP', 'IN_APP']);
      const sms = reminders.find((n) => n.tenantId === tenantA && n.channel === 'SMS')!;
      // The amount is the balance left after the Rs. 40,000 payment.
      expect(sms.body).toBe('Dear Tenant E-101, rent of Rs. 60,000.00 for unit E-101 is due on 05 Dec 2026. Thank you. Lakeview Residencies');
      expect(sms.relatedType).toBe('INVOICE');

      // A job retry on the same day never sends twice.
      expect(await remindersOn('2026-12-02')).toBe(0);

      await remindersOn('2026-12-05');
      expect((await rows({ event: 'PAYMENT_DUE_TODAY' })).map((n) => n.channel).sort()).toEqual(['EMAIL', 'IN_APP', 'IN_APP', 'SMS']);

      for (const day of ['2026-12-06', '2026-12-07', '2026-12-12', '2026-12-13']) await remindersOn(day);
      const overdue = await rows({ event: 'OVERDUE_NOTICE', tenantId: tenantA });
      const dates = [...new Set(overdue.map((n) => n.createdAt.toISOString().slice(0, 10)))];
      expect(dates).toEqual(['2026-12-06', '2026-12-13']);
      // Critical email still reaches tenant B, whose email is off. Their SMS stays off.
      const forB = await rows({ event: 'OVERDUE_NOTICE', tenantId: tenantB, createdAt: new Date('2026-12-06T03:35:00Z') });
      expect(forB.map((n) => n.channel)).toEqual(['EMAIL', 'IN_APP']);
    });

    it('stops once the invoice is paid', async () => {
      at('2026-12-14T10:00:00+05:30');
      await http
        .post('/api/v1/payments')
        .set(as('ACCOUNTANT'))
        .send({ leaseId: leaseA, amountCents: 50_000_000, method: 'BANK_TRANSFER', reference: 'TRF1', allocationMode: 'AUTO' })
        .expect(201);
      await remindersOn('2026-12-20');
      expect(await prisma.notification.count({ where: { event: 'OVERDUE_NOTICE', tenantId: tenantA, createdAt: { gte: new Date('2026-12-19T00:00:00Z') } } })).toBe(0);
      expect(await prisma.notification.count({ where: { event: 'OVERDUE_NOTICE', tenantId: tenantB, createdAt: { gte: new Date('2026-12-19T00:00:00Z') } } })).toBe(2);
    });

    it('alerts at 90, 60 and 30 days before the lease end, when switched on', async () => {
      at('2026-11-30T09:10:00+05:30');
      // Tenant B's lease ends 28 Feb 2027, 90 days away. Their email is off and expiry is not critical.
      expect(await notifier.leaseExpiryAlerts(prisma, '2026-11-30')).toBe(1);
      const alerts = await rows({ event: 'LEASE_EXPIRY_90' });
      expect(alerts.map((n) => [n.tenantId, n.channel, n.body])).toEqual([
        [tenantB, 'IN_APP', 'Your lease for unit E-102 ends on 28 Feb 2027. Contact the office to discuss renewal.'],
      ]);
      await prisma.reminderSchedule.update({ where: { id: 1 }, data: { expiry60: false } });
      at('2026-12-30T09:10:00+05:30');
      expect(await notifier.leaseExpiryAlerts(prisma, '2026-12-30')).toBe(0);
    });
  });

  describe('inboxes (7.4)', () => {
    it('tenants see only their own messages, on every channel', async () => {
      const own = await list('TENANT');
      expect(own.total).toBeGreaterThan(0);
      expect(own.items.every((n) => n.tenantId === tenantA)).toBe(true);
      expect(new Set(own.items.map((n) => n.channel))).toEqual(new Set(['EMAIL', 'SMS', 'WHATSAPP', 'IN_APP']));
      const forced = await list('TENANT', `?tenantId=${tenantB}`);
      expect(forced.total).toBe(0);
      // Default sort is newest first.
      const stamps = own.items.map((n) => n.createdAt);
      expect([...stamps].sort().reverse()).toEqual(stamps);
    });

    it('staff see everything, or only their own in app alerts with mine=true; maintenance always only theirs', async () => {
      at('2026-12-20T12:00:00+05:30');
      await notifier.notifyUsers(prisma, {
        event: 'MAINTENANCE_UPDATE',
        userIds: [users.MANAGER!, users.MAINTENANCE!],
        subject: 'New maintenance request',
        body: 'Unit E-101 reported a leak.',
        at: clock.now(),
      });
      const all = await list('MANAGER');
      expect(all.total).toBe(await prisma.notification.count());
      const mine = await list('MANAGER', '?mine=true&channel=IN_APP');
      expect(mine.items.map((n) => n.subject)).toEqual(['New maintenance request']);
      expect(mine.items[0]).toMatchObject({ userId: users.MANAGER, tenantId: null, recipient: 'manager@rms.test', status: 'SENT', readAt: null });
      const maintenance = await list('MAINTENANCE');
      expect(maintenance.total).toBe(1);
      expect((await list('ACCOUNTANT', '?mine=true')).total).toBe(0);
    });

    it('filters and searches, and counts unread for the bell', async () => {
      expect((await list('ACCOUNTANT', '?channel=SMS&event=PAYMENT_REMINDER')).items.every((n) => n.channel === 'SMS' && n.event === 'PAYMENT_REMINDER')).toBe(true);
      expect((await list('ACCOUNTANT', '?status=QUEUED')).items.every((n) => n.status === 'QUEUED')).toBe(true);
      const search = await list('ACCOUNTANT', '?search=leak');
      expect(search.total).toBe(2);
      const bell = await list('TENANT', '?page=1&pageSize=1&unreadOnly=true&channel=IN_APP&mine=true');
      expect(bell.items).toHaveLength(1);
      expect(bell.total).toBe(await prisma.notification.count({ where: { tenantId: tenantA, channel: 'IN_APP', readAt: null } }));
      await http.get('/api/v1/notifications?channel=FAX').set(as('ACCOUNTANT')).expect(422);
    });

    it('marks one read (recipient only, idempotent) and then all read', async () => {
      const [first] = (await list('TENANT', '?channel=IN_APP&unreadOnly=true')).items;
      at('2026-12-20T13:00:00+05:30');
      const read = await http.post(`/api/v1/notifications/${first.id}/read`).set(as('TENANT')).expect(200);
      expect(read.body).toMatchObject({ status: 'READ', readAt: '2026-12-20T13:00:00+05:30' });
      at('2026-12-20T14:00:00+05:30');
      const again = await http.post(`/api/v1/notifications/${first.id}/read`).set(as('TENANT')).expect(200);
      expect(again.body.readAt).toBe('2026-12-20T13:00:00+05:30');
      await http.post(`/api/v1/notifications/${first.id}/read`).set(as('OTHER_TENANT')).expect(403);
      await http.post(`/api/v1/notifications/${first.id}/read`).set(as('MANAGER')).expect(403);
      await http.post('/api/v1/notifications/00000000-0000-4000-8000-000000000000/read').set(as('TENANT')).expect(404);

      // Reading an email keeps its delivery status.
      const email = (await list('TENANT', '?channel=EMAIL')).items[0];
      const readEmail = await http.post(`/api/v1/notifications/${email.id}/read`).set(as('TENANT')).expect(200);
      expect(readEmail.body.status).toBe(email.status);

      await http.post('/api/v1/notifications/read-all?mine=true').set(as('TENANT')).expect(204);
      expect((await list('TENANT', '?channel=IN_APP&unreadOnly=true')).total).toBe(0);
      // Someone else's inbox is untouched.
      expect((await list('OTHER_TENANT', '?channel=IN_APP&unreadOnly=true')).total).toBeGreaterThan(0);
      expect((await list('MANAGER', '?mine=true&unreadOnly=true')).total).toBe(1);
    });
  });

  describe('delivery retries (7.1)', () => {
    it('retries a failing provider, then marks the message FAILED with the reason', async () => {
      const send = jest.spyOn(dispatcher, 'send').mockRejectedValue(new Error('Gateway timeout'));
      try {
        at('2026-12-21T09:00:00+05:30');
        const res = await http
          .post('/api/v1/notifications/send')
          .set(as('ACCOUNTANT'))
          .send({ tenantId: tenantA, channel: 'SMS', event: 'PAYMENT_DUE_TODAY' })
          .expect(201);
        const id = (res.body as Notification).id;
        await flush();
        await dispatcher.flush();
        await dispatcher.flush();
        const row = await prisma.notification.findUniqueOrThrow({ where: { id } });
        expect(row).toMatchObject({ status: 'FAILED', attempts: 3, failureReason: 'Gateway timeout', sentAt: null });
      } finally {
        send.mockRestore();
      }
    });
  });
});
