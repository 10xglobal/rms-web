import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Role } from '@prisma/client';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { PasswordService } from '../src/auth/password.service';
import { BillingEngine } from '../src/billing/billing-engine';
import { ClockService } from '../src/common/time/clock.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { resetTestData } from './utils/db';

const PASSWORD = 'test-only-password';

interface Charge {
  kind: string;
  targetType: 'INVOICE' | 'PENALTY';
  invoiceId: string | null;
  penaltyId: string | null;
  outstandingCents: number;
  label: string;
  date: string;
}

/**
 * Billing (handover 3.6 and 4.1 to 4.5), following the worked examples: invoice generation,
 * penalties with grace and base, AUTO and MANUAL allocation, credit, void, reversal and backfill.
 * The tests run in order and share one data set, the clock is frozen per step.
 */
describe('billing: invoices, payments, penalties, ledger (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let clock: ClockService;
  let engine: BillingEngine;
  let http: TestAgent;
  const tokens: Partial<Record<Role | 'OTHER_TENANT', string>> = {};
  let leaseA: string;
  let leaseB: string;
  let rentInvoiceA: string;

  const as = (role: Role | 'OTHER_TENANT') => ({ Authorization: `Bearer ${tokens[role]}` });
  const at = (moment: string) => clock.freeze(moment);

  async function makeUser(email: string, role: Role, tenantId: string | null = null): Promise<string> {
    const passwordHash = await app.get(PasswordService).hash(PASSWORD);
    await prisma.user.create({ data: { name: email.split('@')[0], email, role, passwordHash, tenantId } });
    const res = await http.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return (res.body as { accessToken: string }).accessToken;
  }

  async function makeLease(unitNo: string, idNumber: string, rentCents: number, dueDay: number): Promise<{ leaseId: string; tenantId: string }> {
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
      .send({ unitId: unit.id, tenantId: tenant.id, startDate: '2026-01-01', endDate: '2027-12-31', monthlyRentCents: rentCents, depositCents: rentCents * 3, dueDay })
      .expect(201);
    return { leaseId: (res.body as { id: string }).id, tenantId: tenant.id };
  }

  const charges = async (leaseId: string) =>
    (await http.get(`/api/v1/leases/${leaseId}/outstanding-charges`).set(as('ACCOUNTANT')).expect(200)).body as Charge[];
  const balance = async (leaseId: string) =>
    (await http.get(`/api/v1/leases/${leaseId}/balance`).set(as('ACCOUNTANT')).expect(200)).body as Record<string, number>;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    clock = app.get(ClockService);
    engine = app.get(BillingEngine);
    http = request(app.getHttpServer());
    await resetTestData(prisma);
    await prisma.billingSettings.create({ data: { id: 1 } });
    await prisma.property.create({
      data: { name: 'Lakeview Residencies', address: '48/2 Kotte Road', city: 'Rajagiriya', district: 'Colombo', contactPhone: '+94 11 288 0044', contactEmail: 'office@example.lk' },
    });
    for (const role of ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE'] as Role[]) {
      tokens[role] = await makeUser(`${role.toLowerCase()}@rms.test`, role);
    }
    at('2026-11-20T10:00:00+05:30');
    const a = await makeLease('D-101', '199012345671', 10_000_000, 5);
    const b = await makeLease('D-102', '199012345672', 8_550_000, 10);
    leaseA = a.leaseId;
    leaseB = b.leaseId;
    tokens.TENANT = await makeUser('a@tenant.test', 'TENANT', a.tenantId);
    tokens.OTHER_TENANT = await makeUser('b@tenant.test', 'TENANT', b.tenantId);
  });

  afterAll(async () => {
    clock.unfreeze();
    await app.close();
  });

  describe('invoices (4.1)', () => {
    it('generates rent invoices once per lease and period', async () => {
      at('2026-11-25T00:30:00+05:30');
      const first = await http.post('/api/v1/invoices/generate').set(as('ACCOUNTANT')).send({ period: '2026-12' }).expect(200);
      expect(first.body).toEqual({ period: '2026-12', created: 2, skipped: 0 });
      const again = await http.post('/api/v1/invoices/generate').set(as('SUPER_ADMIN')).send({ period: '2026-12' }).expect(200);
      expect(again.body).toEqual({ period: '2026-12', created: 0, skipped: 2 });

      const list = await http.get(`/api/v1/invoices?leaseId=${leaseA}`).set(as('MANAGER')).expect(200);
      expect(list.body.total).toBe(1);
      const invoice = list.body.items[0];
      expect(invoice).toMatchObject({
        type: 'RENT',
        period: '2026-12',
        description: 'Monthly rent 2026-12',
        amountCents: 10_000_000,
        paidCents: 0,
        balanceCents: 10_000_000,
        issueDate: '2026-11-25',
        dueDate: '2026-12-05',
        status: 'SENT',
        unitNo: 'D-101',
        tenantName: 'Tenant D-101',
      });
      expect(invoice.number).toMatch(/^INV-2026-00000[12]$/);
      rentInvoiceA = invoice.id as string;

      const ledger = await http.get(`/api/v1/leases/${leaseA}/ledger`).set(as('ACCOUNTANT')).expect(200);
      expect(ledger.body.items).toEqual([
        expect.objectContaining({ type: 'INVOICE', debitCents: 10_000_000, creditCents: 0, balanceAfterCents: 10_000_000, description: `${invoice.number} Monthly rent 2026-12`, sourceRef: { type: 'INVOICE', id: invoice.id } }),
      ]);
    });

    it('validates generate and limits it to SA and AC', async () => {
      await http.post('/api/v1/invoices/generate').set(as('MANAGER')).send({ period: '2026-12' }).expect(403);
      const bad = await http.post('/api/v1/invoices/generate').set(as('ACCOUNTANT')).send({ period: '2026-13' }).expect(422);
      expect(bad.body.errors).toEqual({ period: ['Use the format YYYY-MM'] });
    });

    it('creates a manual invoice as DRAFT, sends it once, and rejects bad input', async () => {
      await http.post('/api/v1/invoices').set(as('MANAGER')).send({}).expect(403);
      const invalid = await http
        .post('/api/v1/invoices')
        .set(as('ACCOUNTANT'))
        .send({ leaseId: leaseA, type: 'MAINTENANCE', description: 'Broken mirror', amountCents: 1_250_000, issueDate: '2026-11-25', dueDate: '2026-11-20' })
        .expect(422);
      expect(invalid.body.errors).toEqual({ dueDate: ['Choose a later date'] });
      const duplicate = await http
        .post('/api/v1/invoices')
        .set(as('ACCOUNTANT'))
        .send({ leaseId: leaseA, type: 'RENT', period: '2026-12', description: 'Rent again', amountCents: 100, issueDate: '2026-11-25', dueDate: '2026-12-05' })
        .expect(409);
      expect(duplicate.body.message).toMatch(/^Rent for 2026-12 is already invoiced/);

      const created = await http
        .post('/api/v1/invoices')
        .set(as('ACCOUNTANT'))
        .send({ leaseId: leaseA, type: 'MAINTENANCE', description: 'Broken mirror', amountCents: 1_250_000, issueDate: '2026-11-25', dueDate: '2026-12-09' })
        .expect(201);
      expect(created.body).toMatchObject({ status: 'DRAFT', sentAt: null, amountCents: 1_250_000, number: 'INV-2026-000003' });

      at('2026-11-26T09:00:00+05:30');
      const sent = await http.post(`/api/v1/invoices/${created.body.id}/send`).set(as('ACCOUNTANT')).expect(200);
      expect(sent.body.status).toBe('SENT');
      at('2026-11-27T09:00:00+05:30');
      const again = await http.post(`/api/v1/invoices/${created.body.id}/send`).set(as('ACCOUNTANT')).expect(200);
      expect(again.body.sentAt).toBe(sent.body.sentAt);
    });

    it('voids an unpaid invoice with a ledger credit, once', async () => {
      const inv = await http
        .post('/api/v1/invoices')
        .set(as('ACCOUNTANT'))
        .send({ leaseId: leaseA, type: 'MAINTENANCE', description: 'Wrong charge', amountCents: 500_000, issueDate: '2026-11-27', dueDate: '2026-12-10' })
        .expect(201);
      const short = await http.post(`/api/v1/invoices/${inv.body.id}/void`).set(as('ACCOUNTANT')).send({ reason: '' }).expect(422);
      expect(short.body.errors).toEqual({ reason: ['Give a reason'] });
      const voided = await http.post(`/api/v1/invoices/${inv.body.id}/void`).set(as('ACCOUNTANT')).send({ reason: 'Raised in error' }).expect(200);
      expect(voided.body).toMatchObject({ status: 'VOID', balanceCents: 0 });
      await http.post(`/api/v1/invoices/${inv.body.id}/void`).set(as('ACCOUNTANT')).send({ reason: 'Again' }).expect(409);
      await http.post(`/api/v1/invoices/${inv.body.id}/send`).set(as('ACCOUNTANT')).expect(422);

      const ledger = await http.get(`/api/v1/leases/${leaseA}/ledger?sort=createdAt`).set(as('ACCOUNTANT')).expect(200);
      const last = ledger.body.items[ledger.body.items.length - 1];
      expect(last).toMatchObject({ type: 'REVERSAL', creditCents: 500_000, description: `Void ${inv.body.number}: Raised in error` });
      expect(last.balanceAfterCents).toBe(10_000_000 + 1_250_000);
    });
  });

  describe('penalties (4.3) and allocation (4.4)', () => {
    it('charges nothing in the grace days, then 1% of the unpaid rent', async () => {
      expect(await engine.accruePenalties(prisma, '2026-12-10')).toBe(0);
      expect(await engine.accruePenalties(prisma, '2026-12-11')).toBe(1);
      expect(await engine.accruePenalties(prisma, '2026-12-11')).toBe(0);
      await engine.accruePenalties(prisma, '2026-12-12');
      const penalties = await http.get(`/api/v1/penalties?leaseId=${leaseA}&sort=date`).set(as('MANAGER')).expect(200);
      expect(penalties.body.items).toEqual([
        expect.objectContaining({ date: '2026-12-11', amountCents: 100_000, overdueBaseCents: 10_000_000, rateBps: 100, status: 'ACCRUED', invoiceId: rentInvoiceA }),
        expect.objectContaining({ date: '2026-12-12', amountCents: 100_000, status: 'ACCRUED' }),
      ]);
    });

    it('lists the charges in AUTO order: penalties, rent, maintenance', async () => {
      at('2026-12-12T15:00:00+05:30');
      const list = await charges(leaseA);
      expect(list.map((c) => [c.kind, c.date, c.outstandingCents])).toEqual([
        ['PENALTY', '2026-12-11', 100_000],
        ['PENALTY', '2026-12-12', 100_000],
        ['RENT', '2026-12-05', 10_000_000],
        ['MAINTENANCE', '2026-12-09', 1_250_000],
      ]);
      expect(list[2].label).toBe('Rent 2026-12');
      const b = await balance(leaseA);
      expect(b).toMatchObject({ rentDueCents: 10_000_000, penaltiesDueCents: 200_000, maintenanceDueCents: 1_250_000, totalOutstandingCents: 11_450_000, ledgerBalanceCents: 11_450_000, creditCents: 0, overdueInvoiceCount: 2 });
    });

    it('allocates AUTO oldest first and issues a receipt (Rs. 42,000.00 on day 7)', async () => {
      const res = await http
        .post('/api/v1/payments')
        .set(as('ACCOUNTANT'))
        .send({ leaseId: leaseA, amountCents: 4_200_000, method: 'BANK_TRANSFER', reference: 'ABC123', allocationMode: 'AUTO' })
        .expect(201);
      const { payment, receipt } = res.body;
      expect(payment).toMatchObject({ amountCents: 4_200_000, allocatedCents: 4_200_000, unallocatedCents: 0, status: 'POSTED', method: 'BANK_TRANSFER', reference: 'ABC123', recordedByName: 'accountant' });
      expect((payment.allocations as { targetType: string; amountCents: number }[]).map((a) => [a.targetType, a.amountCents])).toEqual([
        ['PENALTY', 100_000],
        ['PENALTY', 100_000],
        ['INVOICE', 4_000_000],
      ]);
      expect(receipt).toMatchObject({ number: 'RCT-2026-000001', amountCents: 4_200_000, status: 'ISSUED', paymentId: payment.id, leaseId: leaseA });
      expect(payment.receiptId).toBe(receipt.id);

      const invoice = await http.get(`/api/v1/invoices/${rentInvoiceA}`).set(as('ACCOUNTANT')).expect(200);
      expect(invoice.body).toMatchObject({ paidCents: 4_000_000, balanceCents: 6_000_000, status: 'OVERDUE', creditAppliedCents: 0 });
      expect((invoice.body.penalties as { status: string }[]).map((p) => p.status)).toEqual(['PAID', 'PAID']);

      const ledger = await http.get(`/api/v1/leases/${leaseA}/ledger`).set(as('ACCOUNTANT')).expect(200);
      expect(ledger.body.items[0]).toMatchObject({ type: 'PAYMENT', creditCents: 4_200_000, description: 'Payment bank transfer ref ABC123', balanceAfterCents: 7_250_000 });
    });

    it('takes the next penalty on the reduced rent base', async () => {
      expect(await engine.accruePenalties(prisma, '2026-12-13')).toBe(1);
      const p = await http.get(`/api/v1/penalties?leaseId=${leaseA}&from=2026-12-13`).set(as('ACCOUNTANT')).expect(200);
      expect(p.body.items[0]).toMatchObject({ amountCents: 60_000, overdueBaseCents: 6_000_000 });
    });

    it('rejects invalid payments', async () => {
      at('2026-12-13T10:00:00+05:30');
      const list = await charges(leaseA);
      const rent = list.find((c) => c.kind === 'RENT')!;
      const post = (body: Record<string, unknown>) =>
        http.post('/api/v1/payments').set(as('ACCOUNTANT')).send({ leaseId: leaseA, amountCents: 100_000, method: 'CASH', ...body });

      expect((await post({ allocationMode: 'MANUAL', allocations: [] }).expect(422)).body.errors).toEqual({ allocations: ['Add at least one allocation'] });
      expect((await post({ method: 'DEPOSIT_ADJUSTMENT', allocationMode: 'AUTO' }).expect(422)).body.errors).toEqual({ method: ['Deposit adjustments are created by settlements'] });
      expect((await post({ amountCents: 0, allocationMode: 'AUTO' }).expect(422)).body.errors).toEqual({ amountCents: ['Amount must be above zero'] });
      await post({ allocationMode: 'MANUAL', allocations: [{ targetType: 'INVOICE', invoiceId: rent.invoiceId, amountCents: 200_000 }] }).expect(422);
      await post({ allocationMode: 'MANUAL', allocations: [{ targetType: 'INVOICE', invoiceId: '00000000-0000-4000-8000-000000000000', amountCents: 1 }] }).expect(422);
      const dup = await post({
        amountCents: 2,
        allocationMode: 'MANUAL',
        allocations: [
          { targetType: 'INVOICE', invoiceId: rent.invoiceId, amountCents: 1 },
          { targetType: 'INVOICE', invoiceId: rent.invoiceId, amountCents: 1 },
        ],
      }).expect(422);
      expect(dup.body.errors).toEqual({ allocations: ['Each charge can appear only once'] });
      await post({ allocationMode: 'MANUAL', amountCents: 99_000_000, allocations: [{ targetType: 'INVOICE', invoiceId: rent.invoiceId, amountCents: 6_000_001 }] }).expect(422);
      await post({ allocationMode: 'AUTO', paidAt: '2026-12-14T09:00:00+05:30' }).expect(422);
      await post({ allocationMode: 'AUTO' }).set(as('MANAGER')).expect(403);
    });

    it('applies MANUAL allocations exactly and leaves the rest as credit', async () => {
      const list = await charges(leaseA);
      const maintenance = list.find((c) => c.kind === 'MAINTENANCE')!;
      const res = await http
        .post('/api/v1/payments')
        .set(as('SUPER_ADMIN'))
        .send({ leaseId: leaseA, amountCents: 1_300_000, method: 'CASH', allocationMode: 'MANUAL', allocations: [{ targetType: 'INVOICE', invoiceId: maintenance.invoiceId, amountCents: 1_250_000 }] })
        .expect(201);
      expect(res.body.payment).toMatchObject({ allocatedCents: 1_250_000, unallocatedCents: 50_000 });
      const b = await balance(leaseA);
      expect(b).toMatchObject({ rentDueCents: 6_000_000, penaltiesDueCents: 60_000, maintenanceDueCents: 0, totalOutstandingCents: 6_060_000, ledgerBalanceCents: 6_010_000 });
    });
  });

  describe('overpayment credit (4.5) and reversal (D15)', () => {
    let payment: string;

    it('keeps an overpayment as credit and applies it to the next invoice', async () => {
      at('2026-12-13T11:00:00+05:30');
      const pay = await http
        .post('/api/v1/payments')
        .set(as('ACCOUNTANT'))
        .send({ leaseId: leaseB, amountCents: 15_000_000, method: 'CHEQUE', reference: 'CHQ 100200', allocationMode: 'AUTO' })
        .expect(201);
      payment = pay.body.payment.id as string;
      expect(pay.body.payment).toMatchObject({ allocatedCents: 8_550_000, unallocatedCents: 6_450_000 });
      expect(await balance(leaseB)).toMatchObject({ totalOutstandingCents: 0, ledgerBalanceCents: -6_450_000, creditCents: 6_450_000 });

      const inv = await http
        .post('/api/v1/invoices')
        .set(as('ACCOUNTANT'))
        .send({ leaseId: leaseB, type: 'MAINTENANCE', description: 'Wardrobe door', amountCents: 3_000_000, issueDate: '2026-12-13', dueDate: '2026-12-27' })
        .expect(201);
      expect(inv.body).toMatchObject({ paidCents: 3_000_000, balanceCents: 0, status: 'PAID' });
      const detail = await http.get(`/api/v1/invoices/${inv.body.id}`).set(as('ACCOUNTANT')).expect(200);
      expect(detail.body.creditAppliedCents).toBe(3_000_000);
      expect(detail.body.allocations).toEqual([expect.objectContaining({ paymentId: payment, creditApplied: true, amountCents: 3_000_000, targetLabel: 'Wardrobe door' })]);

      const after = await http.get(`/api/v1/payments/${payment}`).set(as('ACCOUNTANT')).expect(200);
      expect(after.body).toMatchObject({ allocatedCents: 11_550_000, unallocatedCents: 3_450_000 });
      const ledger = await http.get(`/api/v1/leases/${leaseB}/ledger`).set(as('ACCOUNTANT')).expect(200);
      expect(ledger.body.items[0]).toMatchObject({ type: 'CREDIT_APPLIED', debitCents: 0, creditCents: 0, balanceAfterCents: -3_450_000, description: `Credit applied to ${inv.body.number}: Rs. 30,000.00` });
    });

    it('validates and limits reversal', async () => {
      const short = await http.post(`/api/v1/payments/${payment}/reverse`).set(as('ACCOUNTANT')).send({ reasonType: 'MISTAKE', reason: 'oops' }).expect(422);
      expect(short.body.errors).toEqual({ reason: ['Give a reason of at least 5 characters'] });
      await http.post(`/api/v1/payments/${payment}/reverse`).set(as('MANAGER')).send({ reasonType: 'MISTAKE', reason: 'Wrong tenant' }).expect(403);
    });

    it('reverses a payment, its credit and its receipt, and backfills penalties for a bounced cheque', async () => {
      at('2026-12-20T10:00:00+05:30');
      const res = await http
        .post(`/api/v1/payments/${payment}/reverse`)
        .set(as('ACCOUNTANT'))
        .send({ reasonType: 'CHEQUE_BOUNCED', reason: 'Returned by the bank' })
        .expect(200);
      expect(res.body).toMatchObject({ status: 'REVERSED', reverseReasonType: 'CHEQUE_BOUNCED', reverseReason: 'Returned by the bank', reversedByName: 'accountant', unallocatedCents: 0 });
      await http.post(`/api/v1/payments/${payment}/reverse`).set(as('ACCOUNTANT')).send({ reasonType: 'MISTAKE', reason: 'Again please' }).expect(409);

      const receipt = await http.get(`/api/v1/receipts/${res.body.receiptId}`).set(as('ACCOUNTANT')).expect(200);
      expect(receipt.body.status).toBe('REVERSED');

      // Rent due 10 Dec looked paid from 13 Dec (cheque date). Grace ends 15 Dec, so 16 to 19 Dec are charged.
      const penalties = await http.get(`/api/v1/penalties?leaseId=${leaseB}&sort=date`).set(as('ACCOUNTANT')).expect(200);
      expect((penalties.body.items as { date: string; amountCents: number }[]).map((p) => [p.date, p.amountCents])).toEqual([
        ['2026-12-16', 85_500],
        ['2026-12-17', 85_500],
        ['2026-12-18', 85_500],
        ['2026-12-19', 85_500],
      ]);
      const b = await balance(leaseB);
      expect(b).toMatchObject({ rentDueCents: 8_550_000, maintenanceDueCents: 3_000_000, penaltiesDueCents: 342_000, creditCents: 0 });
      expect(b.ledgerBalanceCents).toBe(b.totalOutstandingCents);

      const credited = await http.get(`/api/v1/invoices?leaseId=${leaseB}&type=MAINTENANCE`).set(as('ACCOUNTANT')).expect(200);
      expect(credited.body.items[0]).toMatchObject({ paidCents: 0, balanceCents: 3_000_000, status: 'DRAFT' });
    });

    it('never reverses a deposit adjustment', async () => {
      const admin = await prisma.user.findFirstOrThrow({ where: { role: 'SUPER_ADMIN' } });
      const made = await prisma.$transaction((tx) =>
        engine.recordPayment(
          tx,
          { leaseId: leaseA, amountCents: 100, method: 'DEPOSIT_ADJUSTMENT', reference: null, paidAt: clock.now(), mode: 'AUTO', recordedById: admin.id, noReceipt: true },
          clock.today(),
        ),
      );
      expect(made.receiptId).toBeNull();
      const res = await http.post(`/api/v1/payments/${made.paymentId}/reverse`).set(as('SUPER_ADMIN')).send({ reasonType: 'OTHER', reason: 'Settlement error' }).expect(409);
      expect(res.body.message).toBe('Deposit adjustments are part of a settlement and cannot be reversed');
    });
  });

  describe('waivers', () => {
    it('waives the unpaid part of a penalty, SA only, once', async () => {
      const list = await http.get(`/api/v1/penalties?leaseId=${leaseB}&status=ACCRUED`).set(as('ACCOUNTANT')).expect(200);
      const id = list.body.items[0].id as string;
      await http.post(`/api/v1/penalties/${id}/waive`).set(as('ACCOUNTANT')).send({ reason: 'Bank holiday' }).expect(403);
      const short = await http.post(`/api/v1/penalties/${id}/waive`).set(as('SUPER_ADMIN')).send({ reason: 'no' }).expect(422);
      expect(short.body.errors).toEqual({ reason: ['Give a reason of at least 5 characters'] });
      const before = await balance(leaseB);
      const res = await http.post(`/api/v1/penalties/${id}/waive`).set(as('SUPER_ADMIN')).send({ reason: 'Bank holiday' }).expect(200);
      expect(res.body).toMatchObject({ status: 'WAIVED', waiveReason: 'Bank holiday', amountCents: 85_500 });
      await http.post(`/api/v1/penalties/${id}/waive`).set(as('SUPER_ADMIN')).send({ reason: 'Bank holiday' }).expect(409);
      const after = await balance(leaseB);
      expect(after.penaltiesDueCents).toBe(before.penaltiesDueCents - 85_500);
      expect(after.ledgerBalanceCents).toBe(before.ledgerBalanceCents - 85_500);

      const paid = await http.get(`/api/v1/penalties?leaseId=${leaseA}&status=PAID`).set(as('ACCOUNTANT')).expect(200);
      const conflict = await http.post(`/api/v1/penalties/${paid.body.items[0].id}/waive`).set(as('SUPER_ADMIN')).send({ reason: 'Goodwill gesture' }).expect(409);
      expect(conflict.body.message).toBe('A paid penalty cannot be waived');

      const audit = await prisma.auditLog.findFirst({ where: { action: 'WAIVE', entityId: id } });
      expect(audit?.after).toEqual({ reason: 'Bank holiday' });
    });
  });

  describe('tenant scoping and documents', () => {
    it('shows a tenant only their own money', async () => {
      const invoices = await http.get('/api/v1/invoices').set(as('TENANT')).expect(200);
      expect(new Set((invoices.body.items as { leaseId: string }[]).map((i) => i.leaseId))).toEqual(new Set([leaseA]));
      const payments = await http.get('/api/v1/payments').set(as('TENANT')).expect(200);
      expect((payments.body.items as { leaseId: string }[]).every((p) => p.leaseId === leaseA)).toBe(true);
      const receipts = await http.get('/api/v1/receipts').set(as('OTHER_TENANT')).expect(200);
      expect((receipts.body.items as { leaseId: string }[]).every((r) => r.leaseId === leaseB)).toBe(true);

      await http.get(`/api/v1/invoices/${rentInvoiceA}`).set(as('OTHER_TENANT')).expect(403);
      await http.get(`/api/v1/leases/${leaseA}/balance`).set(as('OTHER_TENANT')).expect(403);
      await http.get(`/api/v1/leases/${leaseA}/ledger`).set(as('OTHER_TENANT')).expect(403);
      await http.get('/api/v1/invoices/00000000-0000-4000-8000-000000000000').set(as('TENANT')).expect(404);
      await http.get('/api/v1/invoices/not-a-uuid').set(as('TENANT')).expect(404);
      await http.post('/api/v1/payments').set(as('TENANT')).send({}).expect(403);
    });

    it('serves invoice and receipt PDFs with a download name', async () => {
      const invoice = await http.get(`/api/v1/invoices/${rentInvoiceA}`).set(as('TENANT')).expect(200);
      const pdf = await http.get(`/api/v1/invoices/${rentInvoiceA}/pdf`).set(as('TENANT')).expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.headers['content-disposition']).toContain(`filename="invoice-${invoice.body.number}.pdf"`);
      expect(Number(pdf.headers['content-length'])).toBeGreaterThan(300);
      await http.get(`/api/v1/invoices/${rentInvoiceA}/pdf`).set(as('OTHER_TENANT')).expect(403);

      const receipts = await http.get('/api/v1/receipts?sort=number').set(as('ACCOUNTANT')).expect(200);
      const first = receipts.body.items[0];
      const rpdf = await http.get(`/api/v1/receipts/${first.id}/pdf`).set(as('ACCOUNTANT')).expect(200);
      expect(rpdf.headers['content-disposition']).toContain(`filename="receipt-${first.number}.pdf"`);
    });
  });

  describe('dashboard', () => {
    it('summarises the figures for staff only', async () => {
      await http.get('/api/v1/dashboard/summary').set(as('TENANT')).expect(403);
      const res = await http.get('/api/v1/dashboard/summary?from=2026-12&to=2026-07').set(as('MAINTENANCE')).expect(200);
      expect(res.body.range).toEqual({ from: '2026-07', to: '2026-12' });
      expect(res.body.monthlyCollections).toHaveLength(6);
      expect(res.body.units).toMatchObject({ total: 2, occupied: 2, occupancyPct: 100 });
      expect(res.body.collections.month).toBe('2026-12');
      // Collected excludes the reversed cheque and the deposit adjustment.
      expect(res.body.collections.collectedCents).toBe(4_200_000 + 1_300_000);
      expect((res.body.topOverdueTenants as { unitNo: string }[]).map((t) => t.unitNo)).toEqual(['D-102', 'D-101']);
    });
  });
});
