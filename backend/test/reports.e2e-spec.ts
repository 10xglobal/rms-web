import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Role } from '@prisma/client';
import { Workbook } from 'exceljs';
import request, { type Response } from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { EXPENSE_CATEGORIES, TEMPLATES } from '../prisma/seed/catalog';
import { PasswordService } from '../src/auth/password.service';
import { BillingEngine } from '../src/billing/billing-engine';
import { ClockService } from '../src/common/time/clock.service';
import type { ArrearsReport, IncomeExpenseReport, OccupancyReport, ProfitLossReport, TenantStatementReport } from '../src/contract/types';
import { JobRunner } from '../src/jobs/job-runner.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { resetTestData } from './utils/db';

const PASSWORD = 'test-only-password';

/** Binary bodies (PDF and xlsx) collected as a Buffer. Superagent hands the raw response stream here. */
const binary = (res: Response, done: (err: Error | null, body: Buffer) => void): void => {
  const stream = res as unknown as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  stream.on('end', () => done(null, Buffer.concat(chunks)));
};

/** Reports (handover 4.11) and the monthly-statements job (handover 5). */
describe('reports (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let clock: ClockService;
  let runner: JobRunner;
  let http: TestAgent;
  const tokens: Partial<Record<Role | 'OTHER_TENANT', string>> = {};
  let leaseA: string;
  let leaseB: string;

  const as = (who: Role | 'OTHER_TENANT') => ({ Authorization: `Bearer ${tokens[who]}` });
  const at = (moment: string) => clock.freeze(moment);
  const get = async <T>(path: string, who: Role | 'OTHER_TENANT' = 'ACCOUNTANT') => (await http.get(`/api/v1/reports/${path}`).set(as(who)).expect(200)).body as T;

  async function makeUser(who: Role | 'OTHER_TENANT', email: string, role: Role, tenantId: string | null = null): Promise<void> {
    const passwordHash = await app.get(PasswordService).hash(PASSWORD);
    await prisma.user.create({ data: { name: email.split('@')[0], email, role, passwordHash, tenantId } });
    tokens[who] = ((await http.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200)).body as { accessToken: string }).accessToken;
  }

  async function makeUnit(unitNo: string, baseRent: number, status: 'VACANT' | 'MAINTENANCE' = 'VACANT'): Promise<string> {
    const property = await prisma.property.findFirstOrThrow();
    return (await prisma.unit.create({ data: { propertyId: property.id, unitNo, type: 'TWO_BED', floor: 1, sizeSqft: 900, bedrooms: 2, baseRent, status } })).id;
  }

  async function makeLease(unitId: string, idNumber: string, rentCents: number): Promise<{ leaseId: string; tenantId: string }> {
    const tenant = await prisma.tenant.create({
      data: { fullName: `Tenant ${idNumber.slice(-1)}`, idType: 'NIC', idNumber, phone: '+94771234567', email: `t${idNumber.slice(-1)}@example.lk`, emergencyName: 'X', emergencyPhone: '+94771234568', emergencyRelationship: 'Friend' },
    });
    const res = await http
      .post('/api/v1/leases')
      .set(as('MANAGER'))
      .send({ unitId, tenantId: tenant.id, startDate: '2026-10-01', endDate: '2027-09-30', monthlyRentCents: rentCents, depositCents: rentCents * 3, dueDay: 5 })
      .expect(201);
    return { leaseId: (res.body as { id: string }).id, tenantId: tenant.id };
  }

  const pay = (leaseId: string, amountCents: number) =>
    http.post('/api/v1/payments').set(as('ACCOUNTANT')).send({ leaseId, amountCents, method: 'BANK_TRANSFER', reference: 'TRF1', allocationMode: 'AUTO' }).expect(201);
  const expense = (category: string, date: string, amountCents: number) =>
    http
      .post('/api/v1/expenses')
      .set(as('ACCOUNTANT'))
      .send({ categoryId: categoryIds.get(category), amountCents, date, vendor: category, description: `${category} ${date}`, recurring: false })
      .expect(201);
  const categoryIds = new Map<string, string>();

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
    await prisma.expenseCategory.createMany({ data: EXPENSE_CATEGORIES });
    for (const c of await prisma.expenseCategory.findMany()) categoryIds.set(c.name, c.id);
    await prisma.property.create({
      data: { name: 'Lakeview Residencies', address: '48/2 Kotte Road', city: 'Rajagiriya', district: 'Colombo', contactPhone: '+94 11 288 0044', contactEmail: 'office@example.lk' },
    });
    for (const role of ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE'] as Role[]) await makeUser(role, `${role.toLowerCase()}@rms.test`, role);

    at('2026-09-20T10:00:00+05:30');
    const a = await makeLease(await makeUnit('A-101', 100_000), '199012345671', 10_000_000);
    const b = await makeLease(await makeUnit('A-102', 80_000), '199012345672', 8_000_000);
    await makeUnit('B-101', 90_000);
    await makeUnit('B-102', 75_000, 'MAINTENANCE');
    leaseA = a.leaseId;
    leaseB = b.leaseId;
    await makeUser('TENANT', 'a@tenant.test', 'TENANT', a.tenantId);
    await makeUser('OTHER_TENANT', 'b@tenant.test', 'TENANT', b.tenantId);

    // December rent, issued 25 Nov and due 5 Dec. A pays in full on 3 Dec, B pays part late.
    at('2026-11-25T00:30:00+05:30');
    await http.post('/api/v1/invoices/generate').set(as('ACCOUNTANT')).send({ period: '2026-12' }).expect(200);
    await expense('Other', '2026-11-15', 1_000_000);
    await expense('Salaries', '2026-12-01', 38_500_000);
    await expense('Security', '2026-12-01', 21_000_000);
    at('2026-12-03T10:00:00+05:30');
    await pay(leaseA, 10_000_000);
    const engine = app.get(BillingEngine);
    for (let day = 6; day <= 20; day++) await engine.accruePenalties(prisma, `2026-12-${String(day).padStart(2, '0')}`);
    at('2026-12-20T11:00:00+05:30');
    await pay(leaseB, 3_000_000);
  }, 60_000);

  afterAll(async () => {
    clock.unfreeze();
    await app.close();
  });

  it('splits a month of cash income and lists expenses largest first (income and expense)', async () => {
    const report = await get<IncomeExpenseReport>('income-expense?month=2026-12');
    expect(report.income.totalCents).toBe(13_000_000);
    expect(report.income.rentCents + report.income.maintenanceCents + report.income.penaltiesCents).toBe(13_000_000);
    expect(report.income.maintenanceCents).toBe(0);
    expect(report.expensesByCategory.map((c) => [c.categoryName, c.amountCents])).toEqual([
      ['Salaries', 38_500_000],
      ['Security', 21_000_000],
    ]);
    expect(report.totalExpensesCents).toBe(59_500_000);
    expect(report.netCents).toBe(13_000_000 - 59_500_000);
  });

  it('adds the months of a year up (profit and loss)', async () => {
    const report = await get<ProfitLossReport>('profit-loss?year=2026');
    expect(report.months).toHaveLength(12);
    expect(report.months[10]).toEqual({ month: '2026-11', incomeCents: 0, expensesCents: 1_000_000, netCents: -1_000_000 });
    expect(report.months[11]).toMatchObject({ month: '2026-12', incomeCents: 13_000_000, expensesCents: 59_500_000 });
    expect(report.totalIncomeCents).toBe(13_000_000);
    expect(report.totalExpensesCents).toBe(60_500_000);
    expect(report.netProfitCents).toBe(-47_500_000);
    expect(report.expensesByCategory.map((c) => c.categoryName)).toEqual(['Salaries', 'Security', 'Other']);
  });

  it('buckets unpaid charges by days past due (arrears)', async () => {
    const balance = (await http.get(`/api/v1/leases/${leaseB}/balance`).set(as('ACCOUNTANT')).expect(200)).body as { totalOutstandingCents: number; penaltiesDueCents: number };
    const report = await get<ArrearsReport>('arrears');
    expect(report.asOf).toBe('2026-12-20');
    expect(report.rows.map((r) => r.unitNo)).toEqual(['A-102']);
    const [row] = report.rows;
    expect(row).toMatchObject({ leaseId: leaseB, currentCents: 0, days31to60Cents: 0, days61PlusCents: 0, penaltiesCents: balance.penaltiesDueCents, totalCents: balance.totalOutstandingCents });
    expect(row.days1to30Cents + row.penaltiesCents).toBe(row.totalCents);
    expect(report.totalCents).toBe(row.totalCents);
    at('2027-02-10T10:00:00+05:30');
    const later = await get<ArrearsReport>('arrears');
    expect(later.rows[0].days61PlusCents).toBe(row.days1to30Cents);
    at('2026-12-20T11:00:00+05:30');
  });

  it('counts units by status, by block, and over the last 12 months (occupancy)', async () => {
    const report = await get<OccupancyReport>('occupancy', 'MANAGER');
    expect(report).toMatchObject({ totalUnits: 4, occupiedUnits: 2, vacantUnits: 1, maintenanceUnits: 1, occupancyPct: 50, potentialRentLostCents: 16_500_000 });
    expect(report.byBlock).toEqual([
      { block: 'A', totalUnits: 2, occupiedUnits: 2, vacantUnits: 0, maintenanceUnits: 0, occupancyPct: 100 },
      { block: 'B', totalUnits: 2, occupiedUnits: 0, vacantUnits: 1, maintenanceUnits: 1, occupancyPct: 0 },
    ]);
    expect(report.vacant.map((u) => [u.unitNo, u.status, u.baseRentCents])).toEqual([
      ['B-101', 'VACANT', 9_000_000],
      ['B-102', 'MAINTENANCE', 7_500_000],
    ]);
    expect(report.trend).toHaveLength(12);
    expect(report.trend[0].month).toBe('2026-01');
    expect(report.trend.find((t) => t.month === '2026-09')?.occupiedUnits).toBe(0);
    expect(report.trend.find((t) => t.month === '2026-10')).toEqual({ month: '2026-10', occupiedUnits: 2, occupancyPct: 50 });
    expect(report.trend[11]).toEqual({ month: '2026-12', occupiedUnits: 2, occupancyPct: 50 });
  });

  it('builds a tenant statement from the ledger, opening plus charges minus payments', async () => {
    const report = await get<TenantStatementReport>(`tenant-statement?leaseId=${leaseA}&from=2026-12-01&to=2026-12-31`, 'TENANT');
    expect(report).toMatchObject({ from: '2026-12-01', to: '2026-12-31', openingBalanceCents: 10_000_000, totalChargesCents: 0, totalPaymentsCents: 10_000_000, closingBalanceCents: 0 });
    expect(report.lease.id).toBe(leaseA);
    expect(report.tenant.fullName).toBe('Tenant 1');
    expect(report.entries.map((e) => e.type)).toEqual(['PAYMENT']);
    const full = await get<TenantStatementReport>(`tenant-statement?leaseId=${leaseA}`);
    expect(full).toMatchObject({ from: '2026-10-01', to: '2026-12-20', openingBalanceCents: 0, closingBalanceCents: 0 });
    expect(full.totalChargesCents).toBe(full.totalPaymentsCents);
    await http.get(`/api/v1/reports/tenant-statement?leaseId=${leaseB}`).set(as('TENANT')).expect(403);
    await http.get('/api/v1/reports/tenant-statement?leaseId=7f0c2a0e-1d4b-4a59-9f43-1e2d3c4b5a69').set(as('ACCOUNTANT')).expect(404);
    const reversed = await http.get(`/api/v1/reports/tenant-statement?leaseId=${leaseA}&from=2026-12-10&to=2026-12-01`).set(as('ACCOUNTANT')).expect(422);
    expect(reversed.body.errors).toHaveProperty('from');
  });

  it('exports the same figures as a real xlsx and a PDF', async () => {
    const xlsx = await http.get(`/api/v1/reports/tenant-statement?leaseId=${leaseA}&from=2026-12-01&to=2026-12-31&format=xlsx`).set(as('ACCOUNTANT')).buffer(true).parse(binary).expect(200);
    expect(xlsx.headers['content-type']).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(xlsx.headers['content-disposition']).toContain('statement-A-101.xlsx');
    const book = new Workbook();
    await book.xlsx.load(xlsx.body as Parameters<typeof book.xlsx.load>[0]);
    const sheet = book.getWorksheet('Statement')!;
    expect(sheet.getRow(1).values).toEqual([undefined, 'Date', 'Description', 'Debit', 'Credit', 'Balance']);
    expect(sheet.getRow(2).getCell(5).value).toBe(100_000);
    expect(sheet.getRow(2).getCell(5).numFmt).toBe('#,##0.00');
    expect(sheet.getRow(3).getCell(4).value).toBe(100_000);

    const pdf = await http.get('/api/v1/reports/profit-loss?year=2026&format=pdf').set(as('MANAGER')).buffer(true).parse(binary).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toContain('profit-loss-2026.pdf');
    const text = (pdf.body as Buffer).toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('Net profit -Rs. 475,000.00');
    for (const report of ['income-expense?month=2026-12', 'arrears', 'occupancy']) {
      const res = await http.get(`/api/v1/reports/${report}&format=xlsx`.replace(/^([^?]+)&/, '$1?')).set(as('ACCOUNTANT')).buffer(true).parse(binary).expect(200);
      expect((res.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    }
  });

  it('validates queries and keeps reports to finance roles', async () => {
    const r = (path: string, who: Role | 'OTHER_TENANT' = 'ACCOUNTANT') => http.get(`/api/v1/reports/${path}`).set(as(who));
    expect((await r('tenant-statement').expect(422)).body.errors).toEqual({ leaseId: ['Required'] });
    expect((await r('income-expense').expect(422)).body.errors).toHaveProperty('month');
    expect((await r('income-expense?month=2026-13').expect(422)).body.errors).toEqual({ month: ['Use the format YYYY-MM'] });
    expect((await r('profit-loss?year=1999').expect(422)).body.errors).toEqual({ year: ['Enter a four digit year'] });
    expect((await r('profit-loss').expect(422)).body.errors).toHaveProperty('year');
    expect((await r('arrears?format=csv').expect(422)).body.errors).toHaveProperty('format');
    await r('arrears', 'MAINTENANCE').expect(403);
    await r('occupancy', 'TENANT').expect(403);
    await r('income-expense?month=2026-12', 'TENANT').expect(403);
    await r(`tenant-statement?leaseId=${leaseA}`, 'MAINTENANCE').expect(403);
  });

  it('emails last month\'s statement to each live lease once (monthly-statements job)', async () => {
    at('2027-01-01T06:00:00+05:30');
    const files = await prisma.file.count();
    const result = await runner.run('monthly-statements', '2027-01-01');
    expect(result.counts).toEqual({ period: '2026-12', statements: 2 });
    const emails = await prisma.notification.findMany({ where: { event: 'MONTHLY_STATEMENT', channel: 'EMAIL' }, orderBy: { recipient: 'asc' } });
    expect(emails.map((n) => n.recipient)).toEqual(['t1@example.lk', 't2@example.lk']);
    expect(emails[0].body).toMatch(/is attached\.$/);
    // Each email carries its own statement PDF (a signed link would expire after 15 minutes).
    const attached = await prisma.file.findMany({ where: { id: { in: emails.map((n) => n.attachmentFileId!) } } });
    expect(attached).toHaveLength(2);
    expect(attached.every((f) => f.contentType === 'application/pdf' && f.name.endsWith('-2026-12.pdf'))).toBe(true);
    expect(await prisma.file.count()).toBe(files + 2);
    const again = await runner.run('monthly-statements', '2027-01-01', { force: true });
    expect(again.counts).toEqual({ period: '2026-12', statements: 0 });
    expect(await prisma.file.count()).toBe(files + 2);
  });
});
