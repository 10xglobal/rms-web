import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Role } from '@prisma/client';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { PasswordService } from '../src/auth/password.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { simplePdf } from '../prisma/seed/portfolio';
import { createTestApp } from './utils/app';
import { resetTestData } from './utils/db';

const PASSWORD = 'test-only-password';
// 1x1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const tenantBody = (overrides: Record<string, unknown> = {}) => ({
  fullName: 'Amaya Perera',
  idType: 'NIC',
  idNumber: '199012345678',
  phone: '+94 77 123 4567',
  email: 'Amaya.Perera@Example.com',
  whatsapp: '',
  address: '',
  emergencyContact: { name: 'Sunil Perera', phone: '0771234568', relationship: 'Father' },
  ...overrides,
});

describe('portfolio: property, units, tenants, leases (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let http: TestAgent;
  const tokens: Partial<Record<Role, string>> = {};
  let propertyId: string;

  async function makeUser(email: string, role: Role, tenantId: string | null = null): Promise<void> {
    const passwordHash = await app.get(PasswordService).hash(PASSWORD);
    await prisma.user.create({ data: { name: email.split('@')[0], email, role, passwordHash, tenantId } });
  }
  async function login(email: string): Promise<string> {
    const res = await http.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return (res.body as { accessToken: string }).accessToken;
  }
  const as = (role: Role) => ({ Authorization: `Bearer ${tokens[role]}` });

  function createUnit(unitNo: string, extra: Record<string, unknown> = {}) {
    return http
      .post('/api/v1/units')
      .set(as('MANAGER'))
      .send({ propertyId, unitNo, type: 'TWO_BED', floor: 2, sizeSqft: 890, bedrooms: 2, baseRentCents: 12_500_000, ...extra });
  }
  async function createTenant(idNumber: string, email: string) {
    const res = await http.post('/api/v1/tenants').set(as('MANAGER')).send(tenantBody({ idNumber, email })).expect(201);
    return res.body as { id: string };
  }
  function createLease(unitId: string, tenantId: string, extra: Record<string, unknown> = {}) {
    return http
      .post('/api/v1/leases')
      .set(as('MANAGER'))
      .send({ unitId, tenantId, startDate: '2026-01-01', endDate: '2027-12-31', monthlyRentCents: 12_000_000, depositCents: 36_000_000, dueDay: 5, ...extra });
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    http = request(app.getHttpServer());
    await resetTestData(prisma);
    await prisma.billingSettings.create({ data: { id: 1 } });
    const property = await prisma.property.create({
      data: {
        name: 'Lakeview Residencies',
        address: '48/2 Kotte Road',
        city: 'Rajagiriya',
        district: 'Colombo',
        contactPhone: '+94 11 288 0044',
        contactEmail: 'office@example.lk',
      },
    });
    propertyId = property.id;
    for (const role of ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE'] as Role[]) {
      await makeUser(`${role.toLowerCase()}@rms.test`, role);
      tokens[role] = await login(`${role.toLowerCase()}@rms.test`);
    }
  });

  afterAll(async () => {
    await app.close();
  });

  describe('property', () => {
    it('lists the property for staff and hides it from roles not allowed', async () => {
      const res = await http.get('/api/v1/properties').set(as('MAINTENANCE')).expect(200);
      expect(res.body).toMatchObject({ total: 1, items: [{ name: 'Lakeview Residencies', bank: null, logo: null, totalUnits: 0 }] });
    });

    it('requires all four bank fields', async () => {
      const res = await http
        .patch(`/api/v1/properties/${propertyId}`)
        .set(as('MANAGER'))
        .send({ bank: { bankName: 'Commercial Bank', accountName: '', accountNumber: '8001234567', branch: 'Colombo 07' } })
        .expect(422);
      expect(res.body.errors['bank.accountName']).toEqual(['Enter the account name']);

      const ok = await http
        .patch(`/api/v1/properties/${propertyId}`)
        .set(as('MANAGER'))
        .send({ bank: { bankName: 'Commercial Bank', accountName: 'Lakeview (Pvt) Ltd', accountNumber: '8001234567', branch: 'Colombo 07' } })
        .expect(200);
      expect(ok.body.bank).toEqual({ bankName: 'Commercial Bank', accountName: 'Lakeview (Pvt) Ltd', accountNumber: '8001234567', branch: 'Colombo 07' });
    });

    it('accepts only an image as the logo, judged by content', async () => {
      const fake = await http
        .post(`/api/v1/properties/${propertyId}/logo`)
        .set(as('MANAGER'))
        .attach('file', Buffer.from('MZ not really a png'), 'logo.png')
        .expect(422);
      expect(fake.body.errors).toEqual({ file: ['Choose a PNG, JPG or SVG image'] });

      const res = await http.post(`/api/v1/properties/${propertyId}/logo`).set(as('MANAGER')).attach('file', PNG, 'logo.png').expect(200);
      expect(res.body.logo).toMatchObject({ name: 'logo.png', contentType: 'image/png', sizeBytes: PNG.length });
      // The signed URL loads without a token, like an <img> tag would.
      const url = new URL(res.body.logo.url as string);
      const file = await http.get(`${url.pathname}${url.search}`).expect(200);
      expect(file.headers['content-type']).toBe('image/png');
      await http.get(url.pathname).expect(403);
    });

    it('shows payment info to any signed in role', async () => {
      const res = await http.get('/api/v1/property/payment-info').set(as('MAINTENANCE')).expect(200);
      expect(res.body).toMatchObject({ propertyName: 'Lakeview Residencies', contactEmail: 'office@example.lk' });
    });
  });

  describe('units', () => {
    it('creates a unit and refuses a duplicate number in any case', async () => {
      const res = await createUnit('A-101').expect(201);
      expect(res.body).toMatchObject({ unitNo: 'A-101', status: 'VACANT', baseRentCents: 12_500_000, currentLeaseId: null });
      const dup = await createUnit('a-101').expect(409);
      expect(dup.body.message).toBe('Unit a-101 already exists');
    });

    it('validates unit fields', async () => {
      const res = await createUnit('', { floor: 99, baseRentCents: 0 }).expect(422);
      expect(Object.keys(res.body.errors)).toEqual(expect.arrayContaining(['unitNo', 'floor', 'baseRentCents']));
    });

    it('lets only managers and admins create units', async () => {
      await http.post('/api/v1/units').set(as('ACCOUNTANT')).send({}).expect(403);
    });

    it('filters and searches units', async () => {
      await createUnit('B-301', { type: 'STUDIO', floor: 3 }).expect(201);
      const res = await http.get('/api/v1/units?type=STUDIO').set(as('ACCOUNTANT')).expect(200);
      expect((res.body.items as { unitNo: string }[]).map((u) => u.unitNo)).toEqual(['B-301']);
      const byFloor = await http.get('/api/v1/units?floor=2').set(as('ACCOUNTANT')).expect(200);
      expect(byFloor.body.total).toBe(1);
    });
  });

  describe('tenants', () => {
    it('creates a prospect, normalising email and empty optionals', async () => {
      const res = await http.post('/api/v1/tenants').set(as('MANAGER')).send(tenantBody()).expect(201);
      expect(res.body).toMatchObject({ status: 'PROSPECT', email: 'amaya.perera@example.com', whatsapp: null, address: null, currentUnitNo: null });
    });

    it('checks the ID format for the ID type', async () => {
      const nic = await http.post('/api/v1/tenants').set(as('MANAGER')).send(tenantBody({ idNumber: '12345' })).expect(422);
      expect(nic.body.errors).toEqual({ idNumber: ['Enter 9 digits and V or X, or a 12 digit NIC'] });
      const passport = await http
        .post('/api/v1/tenants')
        .set(as('MANAGER'))
        .send(tenantBody({ idType: 'PASSPORT', idNumber: 'N1' }))
        .expect(422);
      expect(passport.body.errors).toEqual({ idNumber: ['Enter 6 to 9 letters and digits'] });
    });

    it('refuses a duplicate ID number in any case', async () => {
      await http.post('/api/v1/tenants').set(as('MANAGER')).send(tenantBody({ idType: 'PASSPORT', idNumber: 'n1234567' })).expect(201);
      const res = await http.post('/api/v1/tenants').set(as('MANAGER')).send(tenantBody({ idType: 'PASSPORT', idNumber: 'N1234567' })).expect(409);
      expect(res.body.message).toBe('A tenant with this ID number already exists');
    });

    it('validates the emergency contact phone with a dotted path', async () => {
      const res = await http
        .post('/api/v1/tenants')
        .set(as('MANAGER'))
        .send(tenantBody({ idNumber: '199112345678', emergencyContact: { name: 'X Y', phone: '12', relationship: 'Friend' } }))
        .expect(422);
      expect(res.body.errors['emergencyContact.phone']).toBeDefined();
    });

    it('is not readable by maintenance staff', async () => {
      await http.get('/api/v1/tenants').set(as('MAINTENANCE')).expect(403);
    });
  });

  describe('leases', () => {
    let unitId: string;
    let tenantId: string;
    let leaseId: string;

    beforeAll(async () => {
      unitId = ((await createUnit('C-101').expect(201)).body as { id: string }).id;
      tenantId = (await createTenant('198812345678', 'lease.holder@example.com')).id;
    });

    it('rejects an end date on or before the start date', async () => {
      const res = await createLease(unitId, tenantId, { endDate: '2026-01-01' }).expect(422);
      expect(res.body.errors).toEqual({ endDate: ['Choose a later date'] });
    });

    it('creates an active lease and links the unit and tenant', async () => {
      const res = await createLease(unitId, tenantId, { rentIncreaseBps: 800 }).expect(201);
      leaseId = res.body.id as string;
      expect(res.body).toMatchObject({
        unitNo: 'C-101',
        tenantName: 'Amaya Perera',
        status: 'ACTIVE',
        monthlyRentCents: 12_000_000,
        initialRentCents: 12_000_000,
        nextRevisionDate: '2027-01-01',
        rentIncreaseBps: 800,
        moveOutDate: null,
      });
      const unit = await http.get(`/api/v1/units/${unitId}`).set(as('ACCOUNTANT')).expect(200);
      expect(unit.body).toMatchObject({ status: 'OCCUPIED', currentLeaseId: leaseId, currentTenantName: 'Amaya Perera' });
      const tenant = await http.get(`/api/v1/tenants/${tenantId}`).set(as('ACCOUNTANT')).expect(200);
      expect(tenant.body).toMatchObject({ status: 'ACTIVE', currentUnitNo: 'C-101' });
    });

    it('allows one live lease per unit and none on a unit under maintenance', async () => {
      const other = await createTenant('197712345678', 'second@example.com');
      const res = await createLease(unitId, other.id).expect(409);
      expect(res.body.message).toBe('Unit C-101 already has a live lease');

      const repair = ((await createUnit('C-102').expect(201)).body as { id: string }).id;
      await http.patch(`/api/v1/units/${repair}`).set(as('MANAGER')).send({ status: 'MAINTENANCE' }).expect(200);
      const blocked = await createLease(repair, other.id).expect(409);
      expect(blocked.body.message).toBe('Unit C-102 is under maintenance');
    });

    it('will not change the status of a unit with a live lease', async () => {
      await http.patch(`/api/v1/units/${unitId}`).set(as('MANAGER')).send({ status: 'VACANT' }).expect(409);
    });

    it('keeps agreement versions, newest first, and serves the file', async () => {
      // QA-07: a lease without an agreement is flagged until one is uploaded.
      const hasAgreement = async () => (await http.get(`/api/v1/leases/${leaseId}`).set(as('MANAGER')).expect(200)).body.hasAgreement as boolean;
      expect(await hasAgreement()).toBe(false);
      await http.post(`/api/v1/leases/${leaseId}/agreements`).set(as('MANAGER')).expect(422);
      const wrong = await http
        .post(`/api/v1/leases/${leaseId}/agreements`)
        .set(as('MANAGER'))
        .attach('file', Buffer.from('plain text'), 'agreement.pdf')
        .expect(422);
      expect(wrong.body.errors).toEqual({ file: ['Choose a PDF, JPG or PNG file'] });

      const pdf = simplePdf('Lease agreement', ['Unit C-101']);
      const v1 = await http
        .post(`/api/v1/leases/${leaseId}/agreements`)
        .set(as('MANAGER'))
        .field('notes', 'Signed copy')
        .attach('file', pdf, '../../etc/agreement.pdf')
        .expect(201);
      expect(v1.body).toMatchObject({ version: 1, notes: 'Signed copy', file: { name: 'agreement.pdf', contentType: 'application/pdf' } });
      await http.post(`/api/v1/leases/${leaseId}/agreements`).set(as('MANAGER')).attach('file', PNG, 'photo.png').expect(201);

      const list = await http.get(`/api/v1/leases/${leaseId}/agreements`).set(as('ACCOUNTANT')).expect(200);
      expect((list.body as { version: number }[]).map((a) => a.version)).toEqual([2, 1]);
      expect(await hasAgreement()).toBe(true);
      const leases = await http.get('/api/v1/leases').query({ pageSize: 100 }).set(as('MANAGER')).expect(200);
      expect((leases.body.items as { id: string; hasAgreement: boolean }[]).find((l) => l.id === leaseId)?.hasAgreement).toBe(true);

      const download = await http
        .get(`/api/v1/leases/${leaseId}/agreements/${v1.body.id as string}/download`)
        .set(as('ACCOUNTANT'))
        .buffer(true)
        .expect(200);
      expect(download.headers['content-type']).toBe('application/pdf');
      expect(download.headers['content-disposition']).toBe("attachment; filename=\"agreement.pdf\"; filename*=UTF-8''agreement.pdf");
    });

    it('scopes a tenant login to their own lease', async () => {
      await makeUser('holder@rms.test', 'TENANT', tenantId);
      tokens.TENANT = await login('holder@rms.test');
      const otherUnit = ((await createUnit('C-201').expect(201)).body as { id: string }).id;
      const otherTenant = await createTenant('196612345678', 'other@example.com');
      const otherLease = ((await createLease(otherUnit, otherTenant.id).expect(201)).body as { id: string }).id;

      const leases = await http.get('/api/v1/leases').set(as('TENANT')).expect(200);
      expect((leases.body.items as { id: string }[]).map((l) => l.id)).toEqual([leaseId]);
      await http.get(`/api/v1/leases/${otherLease}`).set(as('TENANT')).expect(403);
      await http.get(`/api/v1/leases/${otherLease}/agreements`).set(as('TENANT')).expect(403);
      await http.get(`/api/v1/tenants/${otherTenant.id}`).set(as('TENANT')).expect(403);
      await http.get(`/api/v1/units/${otherUnit}`).set(as('TENANT')).expect(403);
      const units = await http.get('/api/v1/units').set(as('TENANT')).expect(200);
      expect((units.body.items as { unitNo: string }[]).map((u) => u.unitNo)).toEqual(['C-101']);
      await http.post('/api/v1/leases').set(as('TENANT')).send({}).expect(403);
      await http.get('/api/v1/leases/00000000-0000-0000-0000-000000000000').set(as('TENANT')).expect(404);
    });

    it('lets the tenant edit only their contact details and channel preferences', async () => {
      const me = await http.get('/api/v1/me/tenant').set(as('TENANT')).expect(200);
      expect(me.body).toMatchObject({ id: tenantId, currentUnitNo: 'C-101' });
      const updated = await http
        .patch('/api/v1/me/tenant')
        .set(as('TENANT'))
        .send({ phone: '0712345678', whatsapp: '', fullName: 'Ignored Name' })
        .expect(200);
      expect(updated.body).toMatchObject({ phone: '0712345678', whatsapp: null, fullName: 'Amaya Perera' });

      const prefs = await http.get('/api/v1/me/notification-preferences').set(as('TENANT')).expect(200);
      expect(prefs.body).toEqual({ email: true, sms: true, whatsapp: true });
      await http.put('/api/v1/me/notification-preferences').set(as('TENANT')).send({ email: true, sms: false, whatsapp: false }).expect(200);
      const again = await http.get('/api/v1/me/notification-preferences').set(as('TENANT')).expect(200);
      expect(again.body).toEqual({ email: true, sms: false, whatsapp: false });
      await http.get('/api/v1/me/tenant').set(as('MANAGER')).expect(403);
    });

    it('renews to a later end date only', async () => {
      const early = await http.post(`/api/v1/leases/${leaseId}/renew`).set(as('MANAGER')).send({ endDate: '2027-06-30' }).expect(422);
      expect(early.body.errors).toEqual({ endDate: ['Choose a later date'] });
      const res = await http
        .post(`/api/v1/leases/${leaseId}/renew`)
        .set(as('MANAGER'))
        .send({ endDate: '2028-12-31', monthlyRentCents: 13_000_000 })
        .expect(200);
      expect(res.body).toMatchObject({ endDate: '2028-12-31', monthlyRentCents: 13_000_000, initialRentCents: 12_000_000, status: 'ACTIVE' });
    });

    it('terminates into move out, once', async () => {
      const bad = await http.post(`/api/v1/leases/${leaseId}/terminate`).set(as('MANAGER')).send({ moveOutDate: '2027-01-31', reason: 'x' }).expect(422);
      expect(bad.body.errors).toEqual({ reason: ['Give a short reason'] });
      const res = await http
        .post(`/api/v1/leases/${leaseId}/terminate`)
        .set(as('MANAGER'))
        .send({ moveOutDate: '2027-01-31', reason: 'Relocating abroad' })
        .expect(200);
      expect(res.body).toMatchObject({ status: 'MOVE_OUT', moveOutDate: '2027-01-31' });
      const unit = await http.get(`/api/v1/units/${unitId}`).set(as('MANAGER')).expect(200);
      expect(unit.body.status).toBe('MOVING_OUT');
      await http.post(`/api/v1/leases/${leaseId}/terminate`).set(as('MANAGER')).send({ moveOutDate: '2027-01-31', reason: 'Again' }).expect(409);
      await http.post(`/api/v1/leases/${leaseId}/renew`).set(as('MANAGER')).send({ endDate: '2029-12-31' }).expect(409);
    });

    it('reports an active lease past its end date as expired, in filters too', async () => {
      const unit = ((await createUnit('D-101').expect(201)).body as { id: string }).id;
      const tenant = await createTenant('195512345678', 'old.lease@example.com');
      const res = await createLease(unit, tenant.id, { startDate: '2020-01-01', endDate: '2021-12-31' }).expect(201);
      expect(res.body.status).toBe('EXPIRED');
      expect(res.body.daysToExpiry).toBeLessThan(0);
      const expired = await http.get('/api/v1/leases?status=EXPIRED').set(as('MANAGER')).expect(200);
      expect((expired.body.items as { unitNo: string }[]).map((l) => l.unitNo)).toEqual(['D-101']);
      const active = await http.get('/api/v1/leases?status=ACTIVE').set(as('MANAGER')).expect(200);
      expect((active.body.items as { unitNo: string }[]).map((l) => l.unitNo)).not.toContain('D-101');
    });

    it('lists leases expiring within N days', async () => {
      const unit = ((await createUnit('D-102').expect(201)).body as { id: string }).id;
      const tenant = await createTenant('194412345678', 'soon@example.com');
      const end = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
      await createLease(unit, tenant.id, { startDate: '2025-01-01', endDate: end }).expect(201);
      const res = await http.get('/api/v1/leases?expiringWithinDays=30').set(as('ACCOUNTANT')).expect(200);
      expect((res.body.items as { unitNo: string }[]).map((l) => l.unitNo)).toEqual(['D-102']);
    });
  });
});
