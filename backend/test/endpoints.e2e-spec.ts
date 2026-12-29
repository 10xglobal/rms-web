import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Role } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { EXPENSE_CATEGORIES, TEMPLATES } from '../prisma/seed/catalog';
import { PasswordService } from '../src/auth/password.service';
import { BillingEngine } from '../src/billing/billing-engine';
import { fromCents } from '../src/common/money/money';
import { ClockService } from '../src/common/time/clock.service';
import { dbDate } from '../src/common/time/dates';
import type { CreatePaymentResponse } from '../src/contract/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { resetTestData } from './utils/db';

/**
 * Every endpoint of docs/api-contract.md section 2, generated from its tables (handover 12.3):
 * the role matrix for all five roles and no token, then tenant and technician scoping on real
 * records of someone else.
 */

const CODES = { SA: 'SUPER_ADMIN', MG: 'MANAGER', AC: 'ACCOUNTANT', MT: 'MAINTENANCE', TN: 'TENANT' } as const satisfies Record<string, Role>;
const ROLES = Object.values(CODES);

interface Endpoint {
  method: 'get' | 'post' | 'patch' | 'put' | 'delete';
  path: string;
  /** PUBLIC, ANY, or the roles allowed. */
  access: 'PUBLIC' | 'ANY' | Role[];
}

function contractEndpoints(): Endpoint[] {
  const markdown = readFileSync(join(__dirname, '..', '..', 'docs', 'api-contract.md'), 'utf8');
  const rows = [...markdown.matchAll(/^\| (GET|POST|PATCH|PUT|DELETE) \| (\/[^ |]*) \| ([A-Z, ]+) \|/gm)];
  return rows.map(([, method, path, roles]) => {
    const codes = roles.split(',').map((r) => r.trim());
    const access = codes[0] === 'PUBLIC' || codes[0] === 'ANY' ? codes[0] : codes.map((c) => CODES[c as keyof typeof CODES]);
    if (Array.isArray(access) && access.some((r) => !r)) throw new Error(`Unknown role code in ${method} ${path}: ${roles}`);
    return { method: method.toLowerCase() as Endpoint['method'], path, access };
  });
}

const ENDPOINTS = contractEndpoints();
const NOBODY = '00000000-0000-4000-8000-000000000000';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const SIGNATURE = `data:image/png;base64,${PNG.toString('base64')}`;

type Who = Role | 'OTHER_TENANT' | 'OTHER_TECH';

describe('endpoints (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let clock: ClockService;
  let http: TestAgent;
  const tokens: Partial<Record<Who, string>> = {};
  const ids: Partial<Record<Who, string>> = {};

  const as = (who: Who) => ({ Authorization: `Bearer ${tokens[who]}` });

  async function makeUser(who: Who, role: Role, tenantId: string | null = null): Promise<void> {
    const email = `${who.toLowerCase()}@endpoints.test`;
    const passwordHash = await app.get(PasswordService).hash('test-only-password');
    const user = await prisma.user.create({ data: { name: `User ${who}`, email, role, passwordHash, tenantId } });
    const res = await http.post('/api/v1/auth/login').send({ email, password: 'test-only-password' }).expect(200);
    tokens[who] = (res.body as { accessToken: string }).accessToken;
    ids[who] = user.id;
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    clock = app.get(ClockService);
    http = request(app.getHttpServer());
    await resetTestData(prisma);
    await prisma.billingSettings.create({ data: { id: 1 } });
    await prisma.reminderSchedule.create({ data: { id: 1 } });
    await prisma.expenseCategory.createMany({ data: EXPENSE_CATEGORIES });
    await prisma.notificationTemplate.createMany({ data: TEMPLATES.map((t) => ({ ...t, active: true })) });
    await prisma.property.create({
      data: { name: 'Lakeview Residencies', address: '48/2 Kotte Road', city: 'Rajagiriya', district: 'Colombo', contactPhone: '+94 11 288 0044', contactEmail: 'office@example.lk' },
    });
    for (const role of ROLES.filter((r) => r !== 'TENANT')) await makeUser(role, role);
    await makeUser('OTHER_TECH', 'MAINTENANCE');
    clock.freeze('2026-12-10T09:00:00+05:30');
  }, 60_000);

  afterAll(async () => {
    clock.unfreeze();
    await app.close();
  });

  it('reads every endpoint of the contract', () => {
    expect(ENDPOINTS.length).toBeGreaterThanOrEqual(120);
    expect(new Set(ENDPOINTS.map((e) => `${e.method} ${e.path}`)).size).toBe(ENDPOINTS.length);
  });

  it('serves no route that the contract does not list (health and Vercel Cron aside)', () => {
    // Express 5 keeps the mounted routes on app.router.stack; only the fields read here are typed.
    const router = (app.getHttpAdapter().getInstance() as { router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] } }).router;
    const served = router.stack
      .filter((layer) => layer.route?.path.startsWith('/api/v1/'))
      .flatMap((layer) => Object.keys(layer.route!.methods).map((m) => `${m} ${layer.route!.path.slice('/api/v1'.length).replace(/:[A-Za-z]+/g, ':p')}`));
    const listed = new Set(ENDPOINTS.map((e) => `${e.method} ${e.path.replace(/\{[A-Za-z]+\}/g, ':p')}`));
    // Health is for uptime monitors, /cron/:batch for Vercel Cron (docs/deploy-vercel.md): no frontend calls either.
    const outsideContract = new Set(['get /health', 'get /cron/:p']);
    expect(served.filter((route) => !listed.has(route) && !outsideContract.has(route)).sort()).toEqual([]);
    expect([...listed].filter((route) => !served.includes(route)).sort()).toEqual([]);
  });

  describe('role matrix', () => {
    beforeAll(async () => {
      // A tenant login for the TN column (the record behind it is never touched here).
      const tenant = await prisma.tenant.create({
        data: { fullName: 'Matrix Tenant', idType: 'NIC', idNumber: '199011112222', phone: '+94771111222', email: 'matrix@example.lk', emergencyName: 'X', emergencyPhone: '+94771111223', emergencyRelationship: 'Friend' },
      });
      await makeUser('TENANT', 'TENANT', tenant.id);
    });

    it.each(ENDPOINTS.map((e) => [`${e.method.toUpperCase()} ${e.path}`, e] as const))('%s', async (_name, endpoint) => {
      const path = `/api/v1${endpoint.path.replace(/\{[A-Za-z]+\}/g, NOBODY)}`;
      const call = (who: Who | null) => {
        const req = http[endpoint.method](path);
        if (who) req.set(as(who));
        return ['post', 'patch', 'put'].includes(endpoint.method) ? req.send({}) : req;
      };
      const problems: string[] = [];
      const anonymous = await call(null);
      if (anonymous.status >= 500) problems.push(`no token: ${anonymous.status}`);
      if (endpoint.access === 'PUBLIC') {
        if (anonymous.status === 401 && !endpoint.path.startsWith('/auth/refresh')) problems.push('no token: 401 on a PUBLIC route');
      } else if (anonymous.status !== 401) {
        problems.push(`no token: ${anonymous.status}, expected 401`);
      }
      for (const role of ROLES) {
        const res = await call(role);
        const allowed = endpoint.access === 'PUBLIC' || endpoint.access === 'ANY' || endpoint.access.includes(role);
        if (res.status >= 500) problems.push(`${role}: ${res.status} ${JSON.stringify(res.body).slice(0, 160)}`);
        else if (!allowed && res.status !== 403) problems.push(`${role}: ${res.status}, expected 403`);
        else if (allowed && endpoint.access !== 'PUBLIC' && (res.status === 401 || res.status === 403)) {
          problems.push(`${role}: ${res.status}, expected the role to be let through (${JSON.stringify(res.body).slice(0, 120)})`);
        }
      }
      expect(problems).toEqual([]);
    });
  });

  describe('scoping', () => {
    const mine: Record<string, string> = {};
    const theirs: Record<string, string> = {};

    /** A unit, tenant and live lease, with a login for the tenant. */
    async function household(who: 'TENANT' | 'OTHER_TENANT', unitNo: string, idNumber: string): Promise<Record<string, string>> {
      const property = await prisma.property.findFirstOrThrow();
      const unit = await prisma.unit.create({ data: { propertyId: property.id, unitNo, type: 'ONE_BED', floor: 2, sizeSqft: 650, bedrooms: 1, baseRent: 80_000 } });
      const tenant = await prisma.tenant.create({
        data: { fullName: `Tenant ${unitNo}`, idType: 'NIC', idNumber, phone: '+94772223333', email: `${unitNo.toLowerCase()}@example.lk`, emergencyName: 'X', emergencyPhone: '+94772223334', emergencyRelationship: 'Friend' },
      });
      const lease = (
        await http
          .post('/api/v1/leases')
          .set(as('MANAGER'))
          .send({ unitId: unit.id, tenantId: tenant.id, startDate: '2026-01-01', endDate: '2027-12-31', monthlyRentCents: 8_000_000, depositCents: 16_000_000, dueDay: 5 })
          .expect(201)
      ).body as { id: string };
      if (who === 'OTHER_TENANT') await makeUser('OTHER_TENANT', 'TENANT', tenant.id);
      else if (ids.TENANT) await prisma.user.update({ where: { id: ids.TENANT }, data: { tenantId: tenant.id } });
      else await makeUser('TENANT', 'TENANT', tenant.id);
      return { unit: unit.id, tenant: tenant.id, lease: lease.id };
    }

    beforeAll(async () => {
      // The matrix tenant becomes household A, a second login holds household B.
      Object.assign(mine, await household('TENANT', 'S-201', '199022223333'));
      Object.assign(theirs, await household('OTHER_TENANT', 'S-202', '199033334444'));
      const billing = app.get(BillingEngine);

      // Records that belong to B.
      const agreement = (await http.post(`/api/v1/leases/${theirs.lease}/agreements`).set(as('MANAGER')).attach('file', Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n'), 'lease.pdf').expect(201)).body as { id: string };
      theirs.agreement = agreement.id;
      const invoice = await prisma.$transaction(async (tx) => {
        const row = await tx.invoice.create({
          data: { number: 'INV-2026-990001', leaseId: theirs.lease, type: 'RENT', period: '2026-11', description: 'Rent Nov 2026', amount: fromCents(8_000_000), issueDate: dbDate('2026-10-25'), dueDate: dbDate('2026-11-05'), status: 'OVERDUE' },
        });
        await billing.postLedger(tx, { leaseId: theirs.lease, type: 'INVOICE', debitCents: 8_000_000, description: row.description, sourceType: 'INVOICE', sourceId: row.id, at: clock.now() });
        return row;
      });
      theirs.invoice = invoice.id;
      theirs.penalty = (await prisma.penalty.create({ data: { leaseId: theirs.lease, invoiceId: invoice.id, date: dbDate('2026-11-20'), overdueBase: fromCents(8_000_000), rateBps: 100, amount: fromCents(80_000) } })).id;
      const paid = (await http.post('/api/v1/payments').set(as('ACCOUNTANT')).send({ leaseId: theirs.lease, amountCents: 1_000_000, method: 'CASH', allocationMode: 'AUTO' }).expect(201)).body as CreatePaymentResponse;
      theirs.payment = paid.payment.id;
      theirs.receipt = paid.receipt.id;
      theirs.revision = (await prisma.rentRevision.create({ data: { leaseId: theirs.lease, effectiveDate: dbDate('2026-12-01'), oldRent: fromCents(8_000_000), newRent: fromCents(8_400_000), rateBps: 500 } })).id;
      // B raises the request (so B may add photos), then the manager assigns it to the other technician.
      theirs.job = ((await http.post('/api/v1/maintenance-jobs').set(as('OTHER_TENANT')).send({ unitId: theirs.unit, title: 'Leaking tap', description: 'Kitchen tap drips', priority: 'MEDIUM' }).expect(201)).body as { id: string }).id;
      await http.patch(`/api/v1/maintenance-jobs/${theirs.job}`).set(as('MANAGER')).send({ assignedToId: ids.OTHER_TECH }).expect(200);
      theirs.inspection = ((await http.post('/api/v1/inspections').set(as('MANAGER')).send({ leaseId: theirs.lease, type: 'MOVE_IN', date: '2026-01-01' }).expect(201)).body as { id: string }).id;
      theirs.settlement = (
        await prisma.depositSettlement.create({
          data: { leaseId: theirs.lease, deposit: fromCents(16_000_000), outstandingRent: fromCents(7_000_000), penalties: 0, maintenance: 0, damages: 0, refund: fromCents(9_000_000) },
        })
      ).id;
      theirs.notification = (
        await prisma.notification.create({ data: { channel: 'IN_APP', event: 'PAYMENT_REMINDER', tenantId: theirs.tenant, userId: ids.OTHER_TENANT, recipient: 'in-app', subject: 'Rent due', body: 'Rent is due.' } })
      ).id;
    }, 60_000);

    /** Each call reads or touches one of B's records. */
    const scoped = (t: Record<string, string>) =>
      [
        ['get', `/units/${t.unit}`],
        ['get', `/tenants/${t.tenant}`],
        ['get', `/leases/${t.lease}`],
        ['get', `/leases/${t.lease}/balance`],
        ['get', `/leases/${t.lease}/outstanding-charges`],
        ['get', `/leases/${t.lease}/ledger`],
        ['get', `/leases/${t.lease}/agreements`],
        ['get', `/leases/${t.lease}/agreements/${t.agreement}/download`],
        ['get', `/leases/${t.lease}/rent-revisions`],
        ['get', `/rent-revisions/${t.revision}/notice/pdf`],
        ['get', `/invoices/${t.invoice}`],
        ['get', `/invoices/${t.invoice}/pdf`],
        ['get', `/payments/${t.payment}`],
        ['get', `/receipts/${t.receipt}`],
        ['get', `/receipts/${t.receipt}/pdf`],
        ['get', `/penalties/${t.penalty}`],
        ['get', `/maintenance-jobs/${t.job}`],
        ['post', `/maintenance-jobs/${t.job}/photos`],
        ['get', `/inspections/${t.inspection}`],
        ['get', `/inspections/${t.inspection}/pdf`],
        ['post', `/inspections/${t.inspection}/signatures`],
        ['get', `/settlements/${t.settlement}`],
        ['get', `/settlements/${t.settlement}/statement/pdf`],
        ['post', `/settlements/${t.settlement}/signatures`],
        ['post', `/notifications/${t.notification}/read`],
        ['get', `/reports/tenant-statement?leaseId=${t.lease}`],
      ] as const;

    const send = (method: 'get' | 'post', path: string, who: Who) => {
      const req = http[method](`/api/v1${path}`).set(as(who));
      if (path.endsWith('/photos')) return req.attach('file', PNG, 'photo.png');
      if (path.endsWith('/signatures')) return req.send({ signerType: 'TENANT', signerName: 'Tenant Signer', imageDataUrl: SIGNATURE });
      return method === 'post' ? req.send({}) : req;
    };

    it('gives a tenant 403 on every record of another tenant', async () => {
      const leaks: string[] = [];
      for (const [method, path] of scoped(theirs)) {
        const res = await send(method, path, 'TENANT');
        if (res.status !== 403) leaks.push(`${method.toUpperCase()} ${path.replace(/[0-9a-f-]{36}/g, ':id')}: ${res.status}`);
      }
      expect(leaks).toEqual([]);
    });

    it('lets the owner reach the same records, so the 403s above are about ownership', async () => {
      const blocked: string[] = [];
      for (const [method, path] of scoped(theirs)) {
        const res = await send(method, path, 'OTHER_TENANT');
        if (res.status === 401 || res.status === 403 || res.status >= 500) blocked.push(`${method.toUpperCase()} ${path.replace(/[0-9a-f-]{36}/g, ':id')}: ${res.status}`);
      }
      expect(blocked).toEqual([]);
    });

    it.each([
      ['units', 'unit', ''],
      ['tenants', 'tenant', ''],
      ['leases', 'lease', ''],
      ['invoices', 'invoice', 'tenantId'],
      ['payments', 'payment', 'tenantId'],
      ['receipts', 'receipt', 'tenantId'],
      ['penalties', 'penalty', 'tenantId'],
      ['rent-revisions', 'revision', 'leaseId'],
      ['maintenance-jobs', 'job', ''],
      ['inspections', 'inspection', 'leaseId'],
      ['settlements', 'settlement', 'leaseId'],
      ['notifications', 'notification', 'tenantId'],
    ])('never lists another tenant on /%s, even when filtered for them', async (resource, key, filter) => {
      const queries = [{}, ...(filter ? [{ [filter]: filter === 'tenantId' ? theirs.tenant : theirs.lease }] : [])];
      for (const query of queries) {
        const res = await http.get(`/api/v1/${resource}`).query({ ...query, pageSize: 500 }).set(as('TENANT'));
        if (res.status === 403) continue;
        expect(res.status).toBe(200);
        const listed = (res.body as { items: { id: string }[] }).items.map((i) => i.id);
        expect(listed).not.toContain(theirs[key]);
      }
      // And the owner does see it, so the check is not passing on an empty list.
      const own = await http.get(`/api/v1/${resource}`).query({ pageSize: 500 }).set(as('OTHER_TENANT')).expect(200);
      expect((own.body as { items: { id: string }[] }).items.map((i) => i.id)).toContain(theirs[key]);
    });

    it('keeps a technician to the jobs assigned to them', async () => {
      await http.get(`/api/v1/maintenance-jobs/${theirs.job}`).set(as('MAINTENANCE')).expect(403);
      await http.patch(`/api/v1/maintenance-jobs/${theirs.job}`).set(as('MAINTENANCE')).send({ status: 'IN_PROGRESS' }).expect(403);
      await http.post(`/api/v1/maintenance-jobs/${theirs.job}/photos`).set(as('MAINTENANCE')).attach('file', PNG, 'p.png').expect(403);
      await http.get(`/api/v1/maintenance-jobs/${theirs.job}`).set(as('OTHER_TECH')).expect(200);
      const list = await http.get('/api/v1/maintenance-jobs').set(as('MAINTENANCE')).expect(200);
      expect((list.body as { items: { id: string }[] }).items.map((j) => j.id)).not.toContain(theirs.job);
    });

    it('answers a tenant from their own profile on /me', async () => {
      const me = await http.get('/api/v1/me/tenant').set(as('TENANT')).expect(200);
      expect((me.body as { id: string }).id).toBe(mine.tenant);
    });
  });
});
