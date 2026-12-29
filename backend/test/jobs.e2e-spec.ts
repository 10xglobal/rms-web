import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Role } from '@prisma/client';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { TEMPLATES } from '../prisma/seed/catalog';
import { PasswordService } from '../src/auth/password.service';
import { BillingEngine } from '../src/billing/billing-engine';
import { ClockService } from '../src/common/time/clock.service';
import type { Paginated, RentRevision } from '../src/contract/types';
import { JobRunner } from '../src/jobs/job-runner.service';
import { NotificationDispatcher } from '../src/notifications/dispatcher.service';
import { MailService } from '../src/notifications/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { resetTestData } from './utils/db';

const PASSWORD = 'test-only-password';

/** Rent revisions (handover 3.5 and 4.2) and the scheduled jobs (handover 5). */
describe('rent revisions and scheduled jobs (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let clock: ClockService;
  let runner: JobRunner;
  let http: TestAgent;
  const tokens: Partial<Record<Role | 'OTHER_TENANT', string>> = {};
  let leaseA: string;
  let leaseB: string;
  let tenantA: string;

  const as = (role: Role | 'OTHER_TENANT') => ({ Authorization: `Bearer ${tokens[role]}` });
  const at = (moment: string) => clock.freeze(moment);
  const rent = async (leaseId: string) =>
    Number((await prisma.lease.findUniqueOrThrow({ where: { id: leaseId }, select: { monthlyRent: true } })).monthlyRent) * 100;

  async function makeUser(email: string, role: Role, tenantId: string | null = null): Promise<string> {
    const passwordHash = await app.get(PasswordService).hash(PASSWORD);
    await prisma.user.create({ data: { name: email.split('@')[0], email, role, passwordHash, tenantId } });
    const res = await http.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return (res.body as { accessToken: string }).accessToken;
  }

  async function makeLease(unitNo: string, idNumber: string, rentCents: number, startDate: string, endDate: string) {
    const property = await prisma.property.findFirstOrThrow();
    const unit = await prisma.unit.create({
      data: { propertyId: property.id, unitNo, type: 'TWO_BED', floor: 1, sizeSqft: 900, bedrooms: 2, baseRent: rentCents / 100 },
    });
    const tenant = await prisma.tenant.create({
      data: { fullName: `Tenant ${unitNo}`, idType: 'NIC', idNumber, phone: '+94771234567', email: `${unitNo.toLowerCase()}@example.lk`, emergencyName: 'X', emergencyPhone: '+94771234568', emergencyRelationship: 'Friend' },
    });
    const res = await http
      .post('/api/v1/leases')
      .set(as('MANAGER'))
      .send({ unitId: unit.id, tenantId: tenant.id, startDate, endDate, monthlyRentCents: rentCents, depositCents: rentCents * 3, dueDay: 5 })
      .expect(201);
    return { leaseId: (res.body as { id: string }).id, tenantId: tenant.id };
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    clock = app.get(ClockService);
    runner = app.get(JobRunner);
    http = request(app.getHttpServer());
    await resetTestData(prisma);
    await prisma.billingSettings.create({ data: { id: 1 } });
    await prisma.reminderSchedule.create({ data: { id: 1 } });
    await prisma.notificationTemplate.createMany({ data: TEMPLATES.map((t) => ({ ...t, active: true })) });
    await prisma.property.create({
      data: { name: 'Lakeview Residencies', address: '48/2 Kotte Road', city: 'Rajagiriya', district: 'Colombo', contactPhone: '+94 11 288 0044', contactEmail: 'office@example.lk' },
    });
    for (const role of ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE'] as Role[]) {
      tokens[role] = await makeUser(`${role.toLowerCase()}@rms.test`, role);
    }
    at('2026-11-20T10:00:00+05:30');
    // A: anniversary 15 Dec 2026. B: ends 31 Dec 2026.
    const a = await makeLease('F-101', '199012345691', 10_000_000, '2025-12-15', '2027-12-14');
    const b = await makeLease('F-102', '199012345692', 8_000_000, '2026-01-01', '2026-12-31');
    leaseA = a.leaseId;
    leaseB = b.leaseId;
    tenantA = a.tenantId;
    tokens.TENANT = await makeUser('a@tenant.test', 'TENANT', a.tenantId);
    tokens.OTHER_TENANT = await makeUser('b@tenant.test', 'TENANT', b.tenantId);
    at('2026-11-25T00:30:00+05:30');
    await http.post('/api/v1/invoices/generate').set(as('ACCOUNTANT')).send({ period: '2026-12' }).expect(200);
  });

  afterAll(async () => {
    clock.unfreeze();
    await app.close();
  });

  describe('rent-revision job', () => {
    it('does nothing before the anniversary', async () => {
      at('2026-12-14T01:30:00+05:30');
      const result = await runner.run('rent-revision', '2026-12-14');
      expect(result).toMatchObject({ skipped: false, counts: { revisions: 0, notifications: 0 } });
    });

    it('revises the rent on the anniversary, moves the next date a year on and sends the notice', async () => {
      at('2026-12-15T01:30:00+05:30');
      const result = await runner.run('rent-revision', '2026-12-15');
      // The email notice, plus the in app copy because tenant A has a login.
      expect(result.counts).toEqual({ revisions: 1, notifications: 2 });
      expect(await rent(leaseA)).toBe(11_000_000);
      const lease = await prisma.lease.findUniqueOrThrow({ where: { id: leaseA } });
      expect(lease.nextRevisionDate.toISOString().slice(0, 10)).toBe('2027-12-15');
      const notices = await prisma.notification.findMany({ where: { event: 'RENT_REVISION_NOTICE', tenantId: tenantA }, orderBy: { channel: 'asc' } });
      expect(notices.map((n) => n.channel)).toEqual(['EMAIL', 'IN_APP']);
      expect(notices[0].body).toBe(
        'Dear Tenant F-101, as per your lease the annual rent revision applies from 15 Dec 2026. Your monthly rent changes from Rs. 100,000.00 to Rs. 110,000.00. A formal notice is attached.',
      );
      // QA-01: the notice letter really is attached.
      await app.get(NotificationDispatcher).flush();
      const mail = app.get(MailService).sent().find((m) => m.to === 'f-101@example.lk' && m.attachments.length > 0);
      expect(mail?.attachments).toEqual(['rent-revision-F-101.pdf']);
    });

    it('is logged once per date: a second run is skipped, a forced one changes nothing', async () => {
      const again = await runner.run('rent-revision', '2026-12-15');
      expect(again.skipped).toBe(true);
      const forced = await runner.run('rent-revision', '2026-12-15', { force: true });
      expect(forced).toMatchObject({ skipped: false, counts: { revisions: 0, notifications: 0 } });
      expect(await prisma.rentRevision.count({ where: { leaseId: leaseA } })).toBe(1);
      expect(await prisma.notification.count({ where: { event: 'RENT_REVISION_NOTICE' } })).toBe(2);
      const run = await prisma.jobRun.findFirstOrThrow({ where: { name: 'rent-revision', runDate: new Date('2026-12-15') } });
      expect(run).toMatchObject({ status: 'SUCCEEDED', counts: { revisions: 0, notifications: 0 }, error: null });
    });
  });

  describe('other jobs', () => {
    it('sync-statuses flips unpaid invoices to OVERDUE and ended leases to EXPIRED', async () => {
      await prisma.invoice.updateMany({ data: { status: 'SENT' } });
      at('2026-12-06T00:05:00+05:30');
      const result = await runner.run('sync-statuses', '2026-12-06');
      expect(result.counts).toEqual({ invoices: 2, leasesExpired: 0 });
      expect(await prisma.invoice.count({ where: { status: 'OVERDUE' } })).toBe(2);
      at('2027-01-01T00:05:00+05:30');
      expect((await runner.run('sync-statuses', '2027-01-01')).counts).toMatchObject({ leasesExpired: 1 });
      expect((await prisma.lease.findUniqueOrThrow({ where: { id: leaseB } })).status).toBe('EXPIRED');
    });

    it('generate-invoices acts from the billing day on, and heals a missed night', async () => {
      at('2026-12-24T00:30:00+05:30');
      expect((await runner.run('generate-invoices', '2026-12-24')).counts).toEqual({ period: 'none', created: 0, skipped: 0 });
      // The 25th was missed. The 26th still creates January's invoices.
      at('2026-12-26T00:30:00+05:30');
      const healed = await runner.run('generate-invoices', '2026-12-26');
      expect(healed.counts).toEqual({ period: '2027-01', created: 2, skipped: 0 });
      // The revised rent applies to January.
      const jan = await prisma.invoice.findFirstOrThrow({ where: { leaseId: leaseA, period: '2027-01' } });
      expect(Number(jan.amount)).toBe(110_000);
      at('2026-12-27T00:30:00+05:30');
      expect((await runner.run('generate-invoices', '2026-12-27')).counts).toEqual({ period: '2027-01', created: 0, skipped: 2 });
    });

    it('accrue-penalties and payment-reminders run for the given date', async () => {
      at('2026-12-11T01:00:00+05:30');
      expect((await runner.run('accrue-penalties', '2026-12-11')).counts).toEqual({ penalties: 2 });
      at('2026-12-06T09:00:00+05:30');
      const reminders = await runner.run('payment-reminders', '2026-12-06');
      // Overdue notice: email and in app for each of the two tenants. The seed has no SMS or WhatsApp templates.
      expect(reminders.counts).toEqual({ notifications: 4 });
      expect(await prisma.notification.count({ where: { channel: { in: ['SMS', 'WHATSAPP'] } } })).toBe(0);
    });

    it('logs a failed run with its error and rethrows it for the queue to retry', async () => {
      const spy = jest.spyOn(app.get(BillingEngine), 'accruePenalties').mockRejectedValueOnce(new Error('database went away'));
      at('2026-12-12T01:00:00+05:30');
      await expect(runner.run('accrue-penalties', '2026-12-12')).rejects.toThrow('database went away');
      const failed = await prisma.jobRun.findFirstOrThrow({ where: { name: 'accrue-penalties', runDate: new Date('2026-12-12') } });
      expect(failed).toMatchObject({ status: 'FAILED', error: 'database went away' });
      // The retry runs again (a failed date is never skipped) and succeeds.
      const retry = await runner.run('accrue-penalties', '2026-12-12');
      expect(retry).toMatchObject({ skipped: false, counts: { penalties: 2 } });
      spy.mockRestore();
    });
  });
  describe('rent revision endpoints', () => {
    it('lists revisions newest first, scoped to the tenant, with the notice link', async () => {
      const res = await http.get('/api/v1/rent-revisions').set(as('ACCOUNTANT')).expect(200);
      const page = res.body as Paginated<RentRevision>;
      expect(page.total).toBe(1);
      expect(page.items[0]).toMatchObject({
        leaseId: leaseA,
        unitNo: 'F-101',
        tenantName: 'Tenant F-101',
        effectiveDate: '2026-12-15',
        oldRentCents: 10_000_000,
        newRentCents: 11_000_000,
        rateBps: 1000,
        noticeDocument: { contentType: 'application/pdf', url: expect.stringMatching(/\/api\/v1\/rent-revisions\/[0-9a-f-]+\/notice\/pdf$/) },
        noticeSentAt: '2026-12-15T01:30:00+05:30',
      });
      expect((await http.get('/api/v1/rent-revisions').set(as('TENANT')).expect(200)).body.total).toBe(1);
      expect((await http.get('/api/v1/rent-revisions').set(as('OTHER_TENANT')).expect(200)).body.total).toBe(0);
      expect((await http.get('/api/v1/rent-revisions?search=f-101').set(as('MANAGER')).expect(200)).body.total).toBe(1);
      expect((await http.get('/api/v1/rent-revisions?from=2026-12-16').set(as('MANAGER')).expect(200)).body.total).toBe(0);
      await http.get('/api/v1/rent-revisions').set(as('MAINTENANCE')).expect(403);
    });

    it('applies an admin override now, keeps the anniversary, audits and announces it', async () => {
      at('2027-02-10T10:00:00+05:30');
      await http.post(`/api/v1/leases/${leaseA}/rent-revisions`).set(as('ACCOUNTANT')).send({ effectiveDate: '2027-03-01', rateBps: 500 }).expect(403);
      const bad = await http.post(`/api/v1/leases/${leaseA}/rent-revisions`).set(as('MANAGER')).send({ effectiveDate: '2028-01-01', rateBps: 0 }).expect(422);
      expect(Object.keys(bad.body.errors as object).sort()).toEqual(['rateBps']);
      const future = await http.post(`/api/v1/leases/${leaseA}/rent-revisions`).set(as('MANAGER')).send({ effectiveDate: '2027-03-01', rateBps: 500 }).expect(422);
      expect(future.body.errors.effectiveDate).toEqual(['Choose today or an earlier date']);
      const outside = await http.post(`/api/v1/leases/${leaseA}/rent-revisions`).set(as('MANAGER')).send({ effectiveDate: '2025-12-01', rateBps: 500 }).expect(422);
      expect(outside.body.errors.effectiveDate[0]).toBe('Choose a date after 15 Dec 2025 and up to 14 Dec 2027');
      const res = await http.post(`/api/v1/leases/${leaseA}/rent-revisions`).set(as('MANAGER')).send({ effectiveDate: '2027-02-10', rateBps: 500 }).expect(201);
      expect(res.body).toMatchObject({ effectiveDate: '2027-02-10', oldRentCents: 11_000_000, newRentCents: 11_550_000, rateBps: 500, noticeSentAt: '2027-02-10T10:00:00+05:30' });
      expect(await rent(leaseA)).toBe(11_550_000);
      const lease = await prisma.lease.findUniqueOrThrow({ where: { id: leaseA } });
      expect(lease.nextRevisionDate.toISOString().slice(0, 10)).toBe('2027-12-15');
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { entity: 'RentRevision', entityId: res.body.id } });
      expect(audit.action).toBe('CREATE');
      expect(await prisma.notification.count({ where: { event: 'RENT_REVISION_NOTICE', relatedId: res.body.id } })).toBe(2);

      const dup = await http.post(`/api/v1/leases/${leaseA}/rent-revisions`).set(as('SUPER_ADMIN')).send({ effectiveDate: '2027-02-10', rateBps: 300 }).expect(409);
      expect(dup.body.message).toBe('This lease already has a revision on 10 Feb 2027');

      // The nightly job on the same day does not announce the override a second time.
      expect((await runner.run('rent-revision', '2027-02-10')).counts).toEqual({ revisions: 0, notifications: 0 });
    });

    it('lists a lease history newest first, with tenant scoping', async () => {
      const res = await http.get(`/api/v1/leases/${leaseA}/rent-revisions`).set(as('TENANT')).expect(200);
      expect((res.body as RentRevision[]).map((r) => r.effectiveDate)).toEqual(['2027-02-10', '2026-12-15']);
      await http.get(`/api/v1/leases/${leaseA}/rent-revisions`).set(as('OTHER_TENANT')).expect(403);
      await http.get('/api/v1/leases/00000000-0000-4000-8000-000000000000/rent-revisions').set(as('MANAGER')).expect(404);
    });

    it('serves the notice PDF to staff and the tenant only', async () => {
      const [revision] = (await http.get(`/api/v1/leases/${leaseA}/rent-revisions`).set(as('MANAGER')).expect(200)).body as RentRevision[];
      const pdf = await http.get(`/api/v1/rent-revisions/${revision.id}/notice/pdf`).set(as('TENANT')).expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.headers['content-disposition']).toContain('rent-revision-F-101.pdf');
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      await http.get(`/api/v1/rent-revisions/${revision.id}/notice/pdf`).set(as('OTHER_TENANT')).expect(403);
      await http.get(`/api/v1/rent-revisions/${revision.id}/notice/pdf`).set(as('MAINTENANCE')).expect(403);
    });

    it('refuses an override on a lease that is not active', async () => {
      await prisma.lease.update({ where: { id: leaseB }, data: { status: 'MOVE_OUT' } });
      await http.post(`/api/v1/leases/${leaseB}/rent-revisions`).set(as('MANAGER')).send({ effectiveDate: '2026-12-01', rateBps: 500 }).expect(409);
      await prisma.lease.update({ where: { id: leaseB }, data: { status: 'ACTIVE' } });
    });
  });

});
