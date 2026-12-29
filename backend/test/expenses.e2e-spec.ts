import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Role } from '@prisma/client';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { EXPENSE_CATEGORIES } from '../prisma/seed/catalog';
import { PasswordService } from '../src/auth/password.service';
import { ClockService } from '../src/common/time/clock.service';
import type { Expense, ExpenseCategory, Paginated } from '../src/contract/types';
import { JobRunner } from '../src/jobs/job-runner.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { resetTestData } from './utils/db';

const PASSWORD = 'test-only-password';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');

/** Expenses, categories (handover 3.8) and the recurring-expenses job (handover 4.8). */
describe('expenses (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let clock: ClockService;
  let runner: JobRunner;
  let http: TestAgent;
  const tokens: Partial<Record<Role, string>> = {};
  const categoryIds = new Map<string, string>();

  const as = (role: Role) => ({ Authorization: `Bearer ${tokens[role]}` });
  const create = (body: Record<string, unknown>, role: Role = 'ACCOUNTANT') =>
    http.post('/api/v1/expenses').set(as(role)).send({ vendor: 'Vendor', description: 'Thing', recurring: false, ...body });
  const list = async (query = '') => (await http.get(`/api/v1/expenses${query}`).set(as('MANAGER')).expect(200)).body as Paginated<Expense>;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    clock = app.get(ClockService);
    runner = app.get(JobRunner);
    http = request(app.getHttpServer());
    await resetTestData(prisma);
    await prisma.expenseCategory.createMany({ data: EXPENSE_CATEGORIES });
    for (const c of await prisma.expenseCategory.findMany()) categoryIds.set(c.name, c.id);
    const passwordHash = await app.get(PasswordService).hash(PASSWORD);
    for (const role of ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE'] as Role[]) {
      const email = `${role.toLowerCase()}@rms.test`;
      await prisma.user.create({ data: { name: role, email, role, passwordHash } });
      tokens[role] = ((await http.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200)).body as { accessToken: string }).accessToken;
    }
    clock.freeze('2026-11-20T10:00:00+05:30');
  });

  afterAll(async () => {
    clock.unfreeze();
    await app.close();
  });

  describe('categories', () => {
    it('lists the seeded categories by name', async () => {
      const res = await http.get('/api/v1/expense-categories').set(as('MANAGER')).expect(200);
      const names = (res.body as ExpenseCategory[]).map((c) => c.name);
      expect(names).toEqual([...EXPENSE_CATEGORIES.map((c) => c.name)].sort());
      await http.get('/api/v1/expense-categories').set(as('MAINTENANCE')).expect(403);
    });

    it('creates, renames and deletes with case insensitive unique names', async () => {
      await http.post('/api/v1/expense-categories').set(as('MANAGER')).send({ name: 'Garden', recurringDefault: false }).expect(403);
      await http.post('/api/v1/expense-categories').set(as('ACCOUNTANT')).send({ name: 'G', recurringDefault: false }).expect(422);
      const made = await http.post('/api/v1/expense-categories').set(as('ACCOUNTANT')).send({ name: 'Garden', recurringDefault: false }).expect(201);
      const id = (made.body as ExpenseCategory).id;
      const dup = await http.post('/api/v1/expense-categories').set(as('SUPER_ADMIN')).send({ name: 'garden', recurringDefault: true }).expect(409);
      expect(dup.body.message).toBe('This category already exists');
      const expense = (await create({ categoryId: id, amountCents: 1_500_000, date: '2026-11-10' }).expect(201)).body as Expense;
      expect(expense.categoryName).toBe('Garden');

      const renamed = await http.patch(`/api/v1/expense-categories/${id}`).set(as('ACCOUNTANT')).send({ name: 'Landscaping', recurringDefault: true }).expect(200);
      expect(renamed.body).toEqual({ id, name: 'Landscaping', recurringDefault: true });
      const after = (await http.get(`/api/v1/expenses/${expense.id}`).set(as('MANAGER')).expect(200)).body as Expense;
      expect(after.categoryName).toBe('Landscaping');
      await http.patch(`/api/v1/expense-categories/${id}`).set(as('ACCOUNTANT')).send({ name: 'landscaping' }).expect(200);
      const clash = await http.patch(`/api/v1/expense-categories/${id}`).set(as('ACCOUNTANT')).send({ name: 'REPAIRS' }).expect(409);
      expect(clash.body.message).toBe('This category already exists');

      const blocked = await http.delete(`/api/v1/expense-categories/${id}`).set(as('ACCOUNTANT')).expect(409);
      expect(blocked.body.message).toBe('Expenses use this category, so it cannot be deleted');
      await http.delete(`/api/v1/expenses/${expense.id}`).set(as('ACCOUNTANT')).expect(204);
      await http.delete(`/api/v1/expense-categories/${id}`).set(as('ACCOUNTANT')).expect(204);
      await http.delete(`/api/v1/expense-categories/${id}`).set(as('ACCOUNTANT')).expect(404);
      const audit = await prisma.auditLog.findMany({ where: { entity: 'ExpenseCategory', entityId: id }, orderBy: { createdAt: 'asc' } });
      expect(audit.map((a) => a.action)).toEqual(['CREATE', 'UPDATE', 'UPDATE', 'DELETE']);
    });
  });

  describe('expenses', () => {
    it('validates the body', async () => {
      const zero = await create({ categoryId: categoryIds.get('Other'), amountCents: 0, date: '2026-11-01' }).expect(422);
      expect(zero.body.errors.amountCents).toEqual(['Amount must be above zero']);
      await create({ categoryId: categoryIds.get('Other'), amountCents: 100, date: '2026-11-31' }).expect(422);
      await create({ categoryId: categoryIds.get('Other'), amountCents: 100, date: '2026-11-01', vendor: '' }).expect(422);
      await create({ categoryId: '7f0c2a0e-1d4b-4a59-9f43-1e2d3c4b5a69', amountCents: 100, date: '2026-11-01' }).expect(404);
      await create({ categoryId: categoryIds.get('Other'), amountCents: 100, date: '2026-11-01' }, 'MANAGER').expect(403);
    });

    it('filters, searches and sorts newest first', async () => {
      await create({ categoryId: categoryIds.get('Security'), amountCents: 21_000_000, date: '2026-10-01', vendor: 'Ceylon Guards', description: 'Security October', recurring: true }).expect(201);
      await create({ categoryId: categoryIds.get('Utilities'), amountCents: 16_000_000, date: '2026-10-01', vendor: 'CEB', description: 'Electricity October', recurring: true }).expect(201);
      await create({ categoryId: categoryIds.get('Taxes'), amountCents: 24_000_000, date: '2026-09-15', vendor: 'CMC', description: 'Quarterly rates' }).expect(201);
      const all = await list();
      expect(all.items.map((e) => e.date)).toEqual(['2026-10-01', '2026-10-01', '2026-09-15']);
      expect((await list('?recurring=true')).total).toBe(2);
      expect((await list('?recurring=false')).items.map((e) => e.vendor)).toEqual(['CMC']);
      expect((await list(`?categoryId=${categoryIds.get('Utilities')}`)).items.map((e) => e.vendor)).toEqual(['CEB']);
      expect((await list('?from=2026-09-20&to=2026-10-31')).total).toBe(2);
      expect((await list('?search=taxes')).items.map((e) => e.vendor)).toEqual(['CMC']);
      expect((await list('?search=guards')).total).toBe(1);
      expect((await list('?sort=amountCents')).items.map((e) => e.amountCents)).toEqual([16_000_000, 21_000_000, 24_000_000]);
    });

    it('updates, attaches and replaces a receipt, then deletes', async () => {
      const expense = (await create({ categoryId: categoryIds.get('Cleaning'), amountCents: 9_500_000, date: '2026-11-01' }).expect(201)).body as Expense;
      expect(expense).toMatchObject({ categoryName: 'Cleaning', amountCents: 9_500_000, receiptFile: null, recurring: false });
      const patched = await http.patch(`/api/v1/expenses/${expense.id}`).set(as('ACCOUNTANT')).send({ amountCents: 9_800_000, categoryId: categoryIds.get('Other') }).expect(200);
      expect(patched.body).toMatchObject({ amountCents: 9_800_000, categoryName: 'Other', date: '2026-11-01' });
      await http.patch(`/api/v1/expenses/${expense.id}`).set(as('MANAGER')).send({ amountCents: 1 }).expect(403);

      const missing = await http.post(`/api/v1/expenses/${expense.id}/receipt`).set(as('ACCOUNTANT')).expect(422);
      expect(missing.body.message).toBe('Attach the receipt');
      await http.post(`/api/v1/expenses/${expense.id}/receipt`).set(as('ACCOUNTANT')).attach('file', Buffer.from('plain text'), 'notes.txt').expect(422);
      const first = await http.post(`/api/v1/expenses/${expense.id}/receipt`).set(as('ACCOUNTANT')).attach('file', PDF, 'receipt.pdf').expect(201);
      expect(first.body).toMatchObject({ name: 'receipt.pdf', contentType: 'application/pdf' });
      const second = await http.post(`/api/v1/expenses/${expense.id}/receipt`).set(as('ACCOUNTANT')).attach('file', PDF, 'receipt-2.pdf').expect(201);
      const got = (await http.get(`/api/v1/expenses/${expense.id}`).set(as('ACCOUNTANT')).expect(200)).body as Expense;
      expect(got.receiptFile?.id).toBe(second.body.id);

      await http.delete(`/api/v1/expenses/${expense.id}`).set(as('MANAGER')).expect(403);
      await http.delete(`/api/v1/expenses/${expense.id}`).set(as('ACCOUNTANT')).expect(204);
      await http.get(`/api/v1/expenses/${expense.id}`).set(as('ACCOUNTANT')).expect(404);
    });
  });

  describe('recurring-expenses job', () => {
    const series = () =>
      prisma.expense.findMany({ where: { recurring: true }, orderBy: [{ vendor: 'asc' }, { date: 'asc' }], select: { vendor: true, date: true, amount: true, recurringKey: true } });

    it('copies the latest recurring row of each series to the 1st, once', async () => {
      const result = await runner.run('recurring-expenses', '2026-12-01');
      expect(result.counts).toEqual({ month: '2026-12', posted: 2 });
      const rows = await series();
      expect(rows.map((r) => [r.vendor, r.date.toISOString().slice(0, 10), Number(r.amount)])).toEqual([
        ['CEB', '2026-10-01', 160_000],
        ['CEB', '2026-12-01', 160_000],
        ['Ceylon Guards', '2026-10-01', 210_000],
        ['Ceylon Guards', '2026-12-01', 210_000],
      ]);
      expect(rows.filter((r) => r.recurringKey).map((r) => r.recurringKey)).toEqual([
        `${categoryIds.get('Utilities')}|CEB|2026-12`,
        `${categoryIds.get('Security')}|Ceylon Guards|2026-12`,
      ]);
      const forced = await runner.run('recurring-expenses', '2026-12-01', { force: true });
      expect(forced.counts).toEqual({ month: '2026-12', posted: 0 });
    });

    it('stops a series whose latest row is no longer recurring, and catches up a missed 1st', async () => {
      const latest = await prisma.expense.findFirstOrThrow({ where: { vendor: 'CEB', date: new Date('2026-12-01') } });
      await http.patch(`/api/v1/expenses/${latest.id}`).set(as('ACCOUNTANT')).send({ recurring: false }).expect(200);
      // The job was down on 1 January: a run on the 5th still dates the copy the 1st.
      const result = await runner.run('recurring-expenses', '2027-01-05');
      expect(result.counts).toEqual({ month: '2027-01', posted: 1 });
      const january = await prisma.expense.findMany({ where: { date: new Date('2027-01-01') }, select: { vendor: true } });
      expect(january.map((e) => e.vendor)).toEqual(['Ceylon Guards']);
    });
  });
});
