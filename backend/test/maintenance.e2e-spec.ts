import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Role } from '@prisma/client';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { EXPENSE_CATEGORIES, TEMPLATES } from '../prisma/seed/catalog';
import { PasswordService } from '../src/auth/password.service';
import { ClockService } from '../src/common/time/clock.service';
import type { CostLine, InvoiceDetail, MaintenanceJob, MaintenanceJobDetail, MaintenanceStaff, Paginated } from '../src/contract/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { resetTestData } from './utils/db';

const PASSWORD = 'test-only-password';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

type Who = Role | 'OTHER_TENANT' | 'OTHER_TECH';

/** Maintenance jobs (handover 3.7 and 4.7). */
describe('maintenance jobs (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let clock: ClockService;
  let http: TestAgent;
  const tokens: Partial<Record<Who, string>> = {};
  const ids: Partial<Record<Who, string>> = {};
  let unitA: string;
  let unitB: string;
  let emptyUnit: string;
  let leaseA: string;

  const as = (who: Who) => ({ Authorization: `Bearer ${tokens[who]}` });
  const at = (moment: string) => clock.freeze(moment);

  async function makeUser(who: Who, email: string, role: Role, tenantId: string | null = null): Promise<void> {
    const passwordHash = await app.get(PasswordService).hash(PASSWORD);
    const user = await prisma.user.create({ data: { name: `User ${who}`, email, role, passwordHash, tenantId } });
    const res = await http.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    tokens[who] = (res.body as { accessToken: string }).accessToken;
    ids[who] = user.id;
  }

  async function makeUnit(unitNo: string): Promise<string> {
    const property = await prisma.property.findFirstOrThrow();
    const unit = await prisma.unit.create({
      data: { propertyId: property.id, unitNo, type: 'TWO_BED', floor: 1, sizeSqft: 900, bedrooms: 2, baseRent: 100_000 },
    });
    return unit.id;
  }

  async function makeLease(unitId: string, idNumber: string): Promise<{ leaseId: string; tenantId: string }> {
    const tenant = await prisma.tenant.create({
      data: { fullName: `Tenant ${idNumber.slice(-2)}`, idType: 'NIC', idNumber, phone: '+94771234567', email: `t${idNumber.slice(-2)}@example.lk`, emergencyName: 'X', emergencyPhone: '+94771234568', emergencyRelationship: 'Friend' },
    });
    const res = await http
      .post('/api/v1/leases')
      .set(as('MANAGER'))
      .send({ unitId, tenantId: tenant.id, startDate: '2026-01-01', endDate: '2027-12-31', monthlyRentCents: 10_000_000, depositCents: 30_000_000, dueDay: 5 })
      .expect(201);
    return { leaseId: (res.body as { id: string }).id, tenantId: tenant.id };
  }

  const createJob = (who: Who, body: Record<string, unknown>) =>
    http.post('/api/v1/maintenance-jobs').set(as(who)).send({ title: 'Leaking tap', description: 'Kitchen tap drips', priority: 'MEDIUM', ...body });

  const addLine = (jobId: string, body: Record<string, unknown>, who: Who = 'MANAGER') =>
    http.post(`/api/v1/maintenance-jobs/${jobId}/cost-lines`).set(as(who)).send(body);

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
    for (const role of ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE'] as Role[]) {
      await makeUser(role, `${role.toLowerCase()}@rms.test`, role);
    }
    await makeUser('OTHER_TECH', 'tech2@rms.test', 'MAINTENANCE');
    at('2026-12-01T09:00:00+05:30');
    unitA = await makeUnit('M-101');
    unitB = await makeUnit('M-102');
    emptyUnit = await makeUnit('M-103');
    const a = await makeLease(unitA, '199012345681');
    const b = await makeLease(unitB, '199012345682');
    leaseA = a.leaseId;
    await makeUser('TENANT', 'a@tenant.test', 'TENANT', a.tenantId);
    await makeUser('OTHER_TENANT', 'b@tenant.test', 'TENANT', b.tenantId);
  });

  afterAll(async () => {
    clock.unfreeze();
    await app.close();
  });

  it('lists active maintenance staff for managers only', async () => {
    const res = await http.get('/api/v1/maintenance-staff').set(as('MANAGER')).expect(200);
    const staff = res.body as MaintenanceStaff[];
    expect(staff.map((s) => s.name).sort()).toEqual(['User MAINTENANCE', 'User OTHER_TECH']);
    expect(Object.keys(staff[0]).sort()).toEqual(['id', 'name']);
    await http.get('/api/v1/maintenance-staff').set(as('ACCOUNTANT')).expect(403);
  });

  it('creates an assigned job as APPROVED, linked to the live lease, and alerts the technician', async () => {
    const res = await createJob('MANAGER', { unitId: unitA, assignedToId: ids.MAINTENANCE, chargeableToTenant: true }).expect(201);
    const job = res.body as MaintenanceJob;
    expect(job).toMatchObject({ number: 'MJ-2026-0001', status: 'APPROVED', leaseId: leaseA, unitNo: 'M-101', chargeableToTenant: true, assignedToName: 'User MAINTENANCE', totalCostCents: 0, invoiceId: null });
    const alerts = await prisma.notification.findMany({ where: { userId: ids.MAINTENANCE, channel: 'IN_APP' } });
    expect(alerts.map((n) => n.subject)).toEqual(['New job assigned']);
  });

  it('rejects a technician that is not active maintenance staff', async () => {
    const res = await createJob('MANAGER', { unitId: unitA, assignedToId: ids.ACCOUNTANT }).expect(422);
    expect(res.body.errors).toHaveProperty('assignedToId');
  });

  it('lets a tenant report on their own unit only, never chargeable, and alerts managers', async () => {
    const res = await createJob('TENANT', { unitId: unitA, chargeableToTenant: true, assignedToId: ids.MAINTENANCE }).expect(201);
    expect(res.body).toMatchObject({ status: 'REQUESTED', chargeableToTenant: false, assignedToId: null, leaseId: leaseA });
    await createJob('TENANT', { unitId: unitB }).expect(403);
    const alerts = await prisma.notification.count({ where: { userId: ids.MANAGER, subject: 'New maintenance request' } });
    expect(alerts).toBe(1);
  });

  it('scopes the list: technicians see their jobs, tenants their lease', async () => {
    const mine = (await http.get('/api/v1/maintenance-jobs').set(as('MAINTENANCE')).expect(200)).body as Paginated<MaintenanceJob>;
    expect(mine.items.map((j) => j.number)).toEqual(['MJ-2026-0001']);
    const other = (await http.get('/api/v1/maintenance-jobs').set(as('OTHER_TECH')).expect(200)).body as Paginated<MaintenanceJob>;
    expect(other.total).toBe(0);
    const tenant = (await http.get('/api/v1/maintenance-jobs').set(as('TENANT')).expect(200)).body as Paginated<MaintenanceJob>;
    expect(tenant.total).toBe(2);
    const outsider = (await http.get('/api/v1/maintenance-jobs').set(as('OTHER_TENANT')).expect(200)).body as Paginated<MaintenanceJob>;
    expect(outsider.total).toBe(0);
    await http.get(`/api/v1/maintenance-jobs/${mine.items[0].id}`).set(as('OTHER_TECH')).expect(403);
    await http.get(`/api/v1/maintenance-jobs/${mine.items[0].id}`).set(as('OTHER_TENANT')).expect(403);
    await http.get('/api/v1/maintenance-jobs/7f0c2a0e-1d4b-4a59-9f43-1e2d3c4b5a69').set(as('MANAGER')).expect(404);
    const search = (await http.get('/api/v1/maintenance-jobs?search=m-101&sort=number').set(as('MANAGER')).expect(200)).body as Paginated<MaintenanceJob>;
    expect(search.items.map((j) => j.number)).toEqual(['MJ-2026-0001', 'MJ-2026-0002']);
  });

  it('moves jobs through the allowed status changes only', async () => {
    const requested = (await createJob('MANAGER', { unitId: unitB })).body as MaintenanceJob;
    expect(requested.status).toBe('REQUESTED');
    const skip = await http.patch(`/api/v1/maintenance-jobs/${requested.id}`).set(as('MANAGER')).send({ status: 'IN_PROGRESS' }).expect(409);
    expect(skip.body.message).toBe('A requested job cannot move to in progress');
    await http.patch(`/api/v1/maintenance-jobs/${requested.id}`).set(as('MANAGER')).send({ status: 'APPROVED' }).expect(422);
    await http.patch(`/api/v1/maintenance-jobs/${requested.id}`).set(as('MANAGER')).send({ status: 'COMPLETED' }).expect(422);
    const assigned = await http.patch(`/api/v1/maintenance-jobs/${requested.id}`).set(as('MANAGER')).send({ assignedToId: ids.OTHER_TECH }).expect(200);
    expect(assigned.body).toMatchObject({ status: 'APPROVED', assignedToName: 'User OTHER_TECH' });
    // The technician may start the work but not reassign, recharge or cancel it.
    await http.patch(`/api/v1/maintenance-jobs/${requested.id}`).set(as('OTHER_TECH')).send({ status: 'CANCELLED' }).expect(403);
    await http.patch(`/api/v1/maintenance-jobs/${requested.id}`).set(as('OTHER_TECH')).send({ chargeableToTenant: true }).expect(403);
    await http.patch(`/api/v1/maintenance-jobs/${requested.id}`).set(as('MAINTENANCE')).send({ status: 'IN_PROGRESS' }).expect(403);
    const started = await http.patch(`/api/v1/maintenance-jobs/${requested.id}`).set(as('OTHER_TECH')).send({ status: 'IN_PROGRESS' }).expect(200);
    expect(started.body.status).toBe('IN_PROGRESS');
    const cancelled = await http.patch(`/api/v1/maintenance-jobs/${requested.id}`).set(as('MANAGER')).send({ status: 'CANCELLED' }).expect(200);
    expect(cancelled.body.status).toBe('CANCELLED');
    // The tenant of unit B heard about each step.
    const updates = await prisma.notification.findMany({ where: { event: 'MAINTENANCE_UPDATE', tenantId: { not: null }, relatedId: requested.id, channel: 'IN_APP' }, orderBy: { createdAt: 'asc' } });
    expect(updates.map((n) => n.body)).toEqual([
      'Your maintenance request for unit M-102 is now assigned to a technician.',
      'Your maintenance request for unit M-102 is now in progress.',
      'Your maintenance request for unit M-102 is now cancelled.',
    ]);
    await http.patch(`/api/v1/maintenance-jobs/${requested.id}`).set(as('MANAGER')).send({ title: 'Too late' }).expect(409);
    expect((await addLine(requested.id, { type: 'LABOUR', description: 'Visit', quantity: 1, unitCostCents: 100 })).body.message).toBe('Cannot add costs to a cancelled job');
    expect((await http.post(`/api/v1/maintenance-jobs/${requested.id}/complete`).set(as('MANAGER')).expect(409)).body.message).toBe('A cancelled job cannot be completed');
  });

  it('bills a chargeable job on completion: 2 x 4,500 labour plus 7,800 material, due in 14 days (handover 4.7)', async () => {
    at('2026-12-02T10:00:00+05:30');
    const job = (await createJob('MANAGER', { unitId: unitA, chargeableToTenant: true, assignedToId: ids.MAINTENANCE })).body as MaintenanceJob;
    const labour = (await addLine(job.id, { type: 'LABOUR', description: 'Electrician labour', quantity: 2, unitCostCents: 450_000 }, 'MAINTENANCE').expect(201)).body as CostLine;
    expect(labour).toMatchObject({ quantity: 2, unitCostCents: 450_000, totalCents: 900_000 });
    await addLine(job.id, { type: 'MATERIAL', description: 'MCB and wiring', quantity: 1, unitCostCents: 780_000 }).expect(201);
    const extra = (await addLine(job.id, { type: 'MATERIAL', description: 'Wrong part', quantity: 1, unitCostCents: 5_000 })).body as CostLine;
    await http.delete(`/api/v1/maintenance-jobs/${job.id}/cost-lines/${extra.id}`).set(as('MANAGER')).expect(204);
    await http.delete(`/api/v1/maintenance-jobs/${job.id}/cost-lines/${extra.id}`).set(as('MANAGER')).expect(404);
    await addLine(job.id, { type: 'LABOUR', description: 'Nothing', quantity: 0, unitCostCents: 100 }).expect(422);
    await http.post(`/api/v1/maintenance-jobs/${job.id}/invoice`).set(as('ACCOUNTANT')).expect(409);

    const done = await http.post(`/api/v1/maintenance-jobs/${job.id}/complete`).set(as('MAINTENANCE')).expect(200);
    expect(done.body).toMatchObject({ status: 'COMPLETED', totalCostCents: 1_680_000 });
    expect(done.body.invoiceId).toEqual(expect.any(String));
    const invoice = (await http.get(`/api/v1/invoices/${done.body.invoiceId}`).set(as('ACCOUNTANT')).expect(200)).body as InvoiceDetail;
    expect(invoice).toMatchObject({ type: 'MAINTENANCE', amountCents: 1_680_000, issueDate: '2026-12-02', dueDate: '2026-12-16', leaseId: leaseA });
    expect(invoice.lineItems.map((l) => [l.type, l.quantity, l.unitCostCents, l.totalCents])).toEqual([
      ['LABOUR', 2, 450_000, 900_000],
      ['MATERIAL', 1, 780_000, 780_000],
    ]);
    const detail = (await http.get(`/api/v1/maintenance-jobs/${job.id}`).set(as('TENANT')).expect(200)).body as MaintenanceJobDetail;
    expect(detail.costLines).toHaveLength(2);
    expect(detail.completedAt).toBe('2026-12-02T10:00:00+05:30');

    // Costs are locked once billed, and completing twice is refused.
    expect((await addLine(job.id, { type: 'LABOUR', description: 'Late', quantity: 1, unitCostCents: 100 }).expect(409)).body.message).toBe(
      'The maintenance invoice has been issued, costs are locked',
    );
    await http.delete(`/api/v1/maintenance-jobs/${job.id}/cost-lines/${labour.id}`).set(as('MANAGER')).expect(409);
    expect((await http.post(`/api/v1/maintenance-jobs/${job.id}/complete`).set(as('MANAGER')).expect(409)).body.message).toBe('Job is already completed');
    expect((await http.post(`/api/v1/maintenance-jobs/${job.id}/invoice`).set(as('ACCOUNTANT')).expect(409)).body.message).toBe(
      'A maintenance invoice already exists for this job',
    );

    // Voiding the invoice unlocks the job (D18), so it can be corrected and billed again.
    await http.post(`/api/v1/invoices/${invoice.id}/void`).set(as('ACCOUNTANT')).send({ reason: 'Wrong material price' }).expect(200);
    const unlocked = (await http.get(`/api/v1/maintenance-jobs/${job.id}`).set(as('MANAGER')).expect(200)).body as MaintenanceJob;
    expect(unlocked.invoiceId).toBeNull();
    await http.delete(`/api/v1/maintenance-jobs/${job.id}/cost-lines/${labour.id}`).set(as('MANAGER')).expect(204);
    const again = await http.post(`/api/v1/maintenance-jobs/${job.id}/invoice`).set(as('ACCOUNTANT')).expect(201);
    expect(again.body).toMatchObject({ type: 'MAINTENANCE', amountCents: 780_000 });
  });

  it('invoices costs added after completion, like the mock example (465,100 cents)', async () => {
    const job = (await createJob('SUPER_ADMIN', { unitId: unitA, chargeableToTenant: true })).body as MaintenanceJob;
    const done = await http.post(`/api/v1/maintenance-jobs/${job.id}/complete`).set(as('SUPER_ADMIN')).expect(200);
    expect(done.body.invoiceId).toBeNull();
    await http.post(`/api/v1/maintenance-jobs/${job.id}/invoice`).set(as('SUPER_ADMIN')).expect(409);
    await addLine(job.id, { type: 'LABOUR', description: 'Plumber', quantity: 1.5, unitCostCents: 250_000 }, 'SUPER_ADMIN').expect(201);
    await addLine(job.id, { type: 'MATERIAL', description: 'Washer set', quantity: 2, unitCostCents: 45_050 }, 'SUPER_ADMIN').expect(201);
    await http.post(`/api/v1/maintenance-jobs/${job.id}/invoice`).set(as('MANAGER')).expect(403);
    const invoice = await http.post(`/api/v1/maintenance-jobs/${job.id}/invoice`).set(as('SUPER_ADMIN')).expect(201);
    expect(invoice.body.amountCents).toBe(465_100);
  });

  it('posts a non chargeable job to Repairs expenses on completion', async () => {
    at('2026-12-03T15:30:00+05:30');
    const job = (await createJob('MANAGER', { unitId: emptyUnit, assignedToId: ids.OTHER_TECH })).body as MaintenanceJob;
    expect(job.leaseId).toBeNull();
    await addLine(job.id, { type: 'LABOUR', description: 'Painter', quantity: 3, unitCostCents: 600_000 }).expect(201);
    await addLine(job.id, { type: 'MATERIAL', description: 'Paint', quantity: 3, unitCostCents: 720_000 }).expect(201);
    const done = await http.post(`/api/v1/maintenance-jobs/${job.id}/complete`).set(as('MANAGER')).expect(200);
    expect(done.body).toMatchObject({ invoiceId: null, totalCostCents: 3_960_000 });
    const expense = await prisma.expense.findFirstOrThrow({ where: { description: { startsWith: job.number } }, include: { category: true } });
    expect(expense.category.name).toBe('Repairs');
    expect(Number(expense.amount)).toBe(39_600);
    expect(expense.vendor).toBe('User OTHER_TECH');
    expect(expense.description).toBe(`${job.number} Leaking tap (unit M-103)`);
    expect(expense.date.toISOString().slice(0, 10)).toBe('2026-12-03');
    expect((await http.post(`/api/v1/maintenance-jobs/${job.id}/invoice`).set(as('ACCOUNTANT')).expect(409)).body.message).toBe('The job has no lease to bill');
  });

  it('accepts photos from the assigned technician and the reporting tenant', async () => {
    const jobs = (await http.get('/api/v1/maintenance-jobs?sort=number').set(as('TENANT')).expect(200)).body as Paginated<MaintenanceJob>;
    const tenantJob = jobs.items.find((j) => j.status === 'REQUESTED')!;
    const ref = await http.post(`/api/v1/maintenance-jobs/${tenantJob.id}/photos`).set(as('TENANT')).attach('file', PNG, 'tap.png').expect(201);
    expect(ref.body).toMatchObject({ name: 'tap.png', contentType: 'image/png' });
    const bad = await http.post(`/api/v1/maintenance-jobs/${tenantJob.id}/photos`).set(as('MANAGER')).attach('file', Buffer.from('%PDF-1.4 nope'), 'scan.pdf').expect(422);
    expect(bad.body.errors).toHaveProperty('file');
    // HEIC is refused with a way out, browsers other than Safari cannot show it (QA-14).
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), Buffer.alloc(16)]);
    const refused = await http.post(`/api/v1/maintenance-jobs/${tenantJob.id}/photos`).set(as('TENANT')).attach('file', heic, 'IMG_0001.HEIC').expect(422);
    expect(refused.body.message).toContain('HEIC');
    expect(refused.body.errors.file[0]).toContain('JPEG or PNG');
    await http.post(`/api/v1/maintenance-jobs/${tenantJob.id}/photos`).set(as('OTHER_TENANT')).attach('file', PNG, 'x.png').expect(403);
    await http.post(`/api/v1/maintenance-jobs/${tenantJob.id}/photos`).set(as('MAINTENANCE')).attach('file', PNG, 'x.png').expect(403);
    const detail = (await http.get(`/api/v1/maintenance-jobs/${tenantJob.id}`).set(as('MANAGER')).expect(200)).body as MaintenanceJobDetail;
    expect(detail.photos.map((p) => p.id)).toEqual([ref.body.id]);
  });

  it('keeps writes to the right roles', async () => {
    const job = (await http.get('/api/v1/maintenance-jobs').set(as('MANAGER')).expect(200)).body as Paginated<MaintenanceJob>;
    const id = job.items[0].id;
    await createJob('ACCOUNTANT', { unitId: unitA }).expect(403);
    await createJob('MAINTENANCE', { unitId: unitA }).expect(403);
    await http.patch(`/api/v1/maintenance-jobs/${id}`).set(as('ACCOUNTANT')).send({ title: 'Nope' }).expect(403);
    await http.patch(`/api/v1/maintenance-jobs/${id}`).set(as('TENANT')).send({ title: 'Nope' }).expect(403);
    await http.post(`/api/v1/maintenance-jobs/${id}/complete`).set(as('TENANT')).expect(403);
    await addLine(id, { type: 'LABOUR', description: 'Visit', quantity: 1, unitCostCents: 100 }, 'ACCOUNTANT').expect(403);
  });
});
