import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Role } from '@prisma/client';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { EXPENSE_CATEGORIES, TEMPLATES } from '../prisma/seed/catalog';
import { PasswordService } from '../src/auth/password.service';
import { BillingEngine } from '../src/billing/billing-engine';
import { fromCents } from '../src/common/money/money';
import { ClockService } from '../src/common/time/clock.service';
import { dbDate } from '../src/common/time/dates';
import type {
  DepositSettlement,
  FileRef,
  Inspection,
  InspectionComparison,
  InspectionDetail,
  InspectionLine,
  InventoryItem,
  Paginated,
  SettlementDetail,
  Signature,
} from '../src/contract/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { resetTestData } from './utils/db';

const PASSWORD = 'test-only-password';
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const PNG = Buffer.from(PNG_B64, 'base64');
const SIGNATURE = `data:image/png;base64,${PNG_B64}`;

type Who = Role | 'OTHER_TENANT';

/** Inventory, inspections, signatures and deposit settlements (handover 3.9, 3.10, 4.9, 4.10). */
describe('inventory, inspections and settlements (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let clock: ClockService;
  let http: TestAgent;
  const tokens: Partial<Record<Who, string>> = {};
  const tenantOf: Partial<Record<Who, string>> = {};
  let seq = 0;

  const as = (who: Who) => ({ Authorization: `Bearer ${tokens[who]}` });

  async function makeUser(who: Who, email: string, role: Role, tenantId: string | null = null): Promise<void> {
    const passwordHash = await app.get(PasswordService).hash(PASSWORD);
    await prisma.user.create({ data: { name: `User ${who}`, email, role, passwordHash, tenantId } });
    const res = await http.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    tokens[who] = (res.body as { accessToken: string }).accessToken;
  }

  /** A unit with a live lease, the tenant and the lease id. */
  async function makeLease(unitNo: string, depositCents: number): Promise<{ unitId: string; leaseId: string; tenantId: string }> {
    const property = await prisma.property.findFirstOrThrow();
    const unit = await prisma.unit.create({
      data: { propertyId: property.id, unitNo, type: 'TWO_BED', floor: 1, sizeSqft: 900, bedrooms: 2, baseRent: 100_000 },
    });
    seq++;
    const tenant = await prisma.tenant.create({
      data: { fullName: `Tenant ${unitNo}`, idType: 'NIC', idNumber: `19901234${String(5600 + seq)}`, phone: '+94771234567', email: `t${seq}@example.lk`, emergencyName: 'X', emergencyPhone: '+94771234568', emergencyRelationship: 'Friend' },
    });
    const res = await http
      .post('/api/v1/leases')
      .set(as('MANAGER'))
      .send({ unitId: unit.id, tenantId: tenant.id, startDate: '2026-01-01', endDate: '2027-12-31', monthlyRentCents: 10_000_000, depositCents, dueDay: 5 })
      .expect(201);
    return { unitId: unit.id, leaseId: (res.body as { id: string }).id, tenantId: tenant.id };
  }

  /** Outstanding rent, maintenance and penalty charges, posted to the ledger like the engine does. */
  async function owe(leaseId: string, cents: { rent: number; maintenance?: number; penalty?: number }): Promise<void> {
    const billing = app.get(BillingEngine);
    await prisma.$transaction(async (tx) => {
      const at = clock.now();
      const invoice = async (type: 'RENT' | 'MAINTENANCE', amount: number, dueDate: string) => {
        seq++;
        const row = await tx.invoice.create({
          data: { number: `INV-2026-9${String(seq).padStart(5, '0')}`, leaseId, type, period: type === 'RENT' ? '2026-11' : null, description: `${type} charge`, amount: fromCents(amount), issueDate: dbDate('2026-10-25'), dueDate: dbDate(dueDate), status: 'OVERDUE' },
        });
        await billing.postLedger(tx, { leaseId, type: 'INVOICE', debitCents: amount, description: row.description, sourceType: 'INVOICE', sourceId: row.id, at });
        return row;
      };
      const rent = await invoice('RENT', cents.rent, '2026-11-05');
      if (cents.maintenance) await invoice('MAINTENANCE', cents.maintenance, '2026-11-20');
      if (cents.penalty) {
        const penalty = await tx.penalty.create({
          data: { leaseId, invoiceId: rent.id, date: dbDate('2026-11-30'), overdueBase: fromCents(cents.rent), rateBps: 100, amount: fromCents(cents.penalty) },
        });
        await billing.postLedger(tx, { leaseId, type: 'PENALTY', debitCents: cents.penalty, description: 'Late penalty', sourceType: 'PENALTY', sourceId: penalty.id, at });
      }
    });
  }

  const addItem = (unitId: string, body: Record<string, unknown> = {}, who: Who = 'MANAGER') =>
    http
      .post('/api/v1/inventory-items')
      .set(as(who))
      .send({ unitId, category: 'FURNITURE', name: 'Wardrobe', quantity: 1, condition: 'GOOD', remarks: null, replacementCostCents: 1_200_000, ...body });

  const createInspection = (leaseId: string, type: 'MOVE_IN' | 'MOVE_OUT', date = '2026-12-10', who: Who = 'MANAGER') =>
    http.post('/api/v1/inspections').set(as(who)).send({ leaseId, type, date, notes: null });

  const signInspection = (id: string, who: Who, signerType: 'TENANT' | 'MANAGER') =>
    http.post(`/api/v1/inspections/${id}/signatures`).set(as(who)).send({ signerType, signerName: `Signer ${signerType}`, imageDataUrl: SIGNATURE });

  const signSettlement = (id: string, who: Who, signerType: 'TENANT' | 'MANAGER') =>
    http.post(`/api/v1/settlements/${id}/signatures`).set(as(who)).send({ signerType, signerName: `Signer ${signerType}`, imageDataUrl: SIGNATURE });

  /** Move-out inspection completed and signed, with optional line edits first. */
  async function moveOut(leaseId: string, edits: { name: string; patch: Record<string, unknown> }[] = []): Promise<InspectionDetail> {
    await http.post(`/api/v1/leases/${leaseId}/terminate`).set(as('MANAGER')).send({ moveOutDate: '2026-12-20', reason: 'Relocating' }).expect(200);
    const created = (await createInspection(leaseId, 'MOVE_OUT').expect(201)).body as InspectionDetail;
    for (const edit of edits) {
      const line = created.lines.find((l) => l.itemName === edit.name)!;
      await http.patch(`/api/v1/inspections/${created.id}/lines/${line.id}`).set(as('MAINTENANCE')).send(edit.patch).expect(200);
    }
    await http.post(`/api/v1/inspections/${created.id}/complete`).set(as('MANAGER')).expect(200);
    return (await http.get(`/api/v1/inspections/${created.id}`).set(as('MANAGER')).expect(200)).body as InspectionDetail;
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
    for (const role of ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE'] as Role[]) {
      await makeUser(role, `${role.toLowerCase()}@rms.test`, role);
    }
    clock.freeze('2026-12-10T09:00:00+05:30');
  }, 60_000);

  afterAll(async () => {
    clock.unfreeze();
    await app.close();
  });

  describe('inventory items', () => {
    let unitId: string;
    beforeAll(async () => {
      ({ unitId } = await makeLease('I-101', 30_000_000));
    });

    it('creates, lists, updates and deletes items with the role matrix', async () => {
      const created = (await addItem(unitId).expect(201)).body as InventoryItem;
      expect(created).toMatchObject({ unitNo: 'I-101', name: 'Wardrobe', replacementCostCents: 1_200_000, photos: [] });
      await addItem(unitId, {}, 'MAINTENANCE').expect(403);
      await addItem(unitId, { quantity: 0 }).expect(422);

      const list = (await http.get('/api/v1/inventory-items').query({ unitId, search: 'ward' }).set(as('ACCOUNTANT')).expect(200)).body as Paginated<InventoryItem>;
      expect(list.items.map((i) => i.id)).toEqual([created.id]);

      const updated = (await http.patch(`/api/v1/inventory-items/${created.id}`).set(as('MAINTENANCE')).send({ condition: 'FAIR', remarks: 'Hinge loose' }).expect(200)).body as InventoryItem;
      expect(updated).toMatchObject({ condition: 'FAIR', remarks: 'Hinge loose' });

      await http.delete(`/api/v1/inventory-items/${created.id}`).set(as('MAINTENANCE')).expect(403);
      await http.delete(`/api/v1/inventory-items/${created.id}`).set(as('MANAGER')).expect(204);
      await http.get('/api/v1/inventory-items').set(as('MANAGER')).query({ unitId }).expect(200).expect((res) => expect((res.body as Paginated<InventoryItem>).total).toBe(0));
    });

    it('accepts image photos only', async () => {
      const item = (await addItem(unitId, { name: 'Sofa' }).expect(201)).body as InventoryItem;
      const photo = (await http.post(`/api/v1/inventory-items/${item.id}/photos`).set(as('MAINTENANCE')).attach('file', PNG, 'sofa.png').expect(201)).body as FileRef;
      expect(photo.contentType).toBe('image/png');
      await http.post(`/api/v1/inventory-items/${item.id}/photos`).set(as('MANAGER')).attach('file', Buffer.from('%PDF-1.4\n%%EOF'), 'a.pdf').expect(422);
      const list = (await http.get('/api/v1/inventory-items').query({ unitId, search: 'Sofa' }).set(as('MANAGER')).expect(200)).body as Paginated<InventoryItem>;
      expect(list.items[0].photos.map((p) => p.id)).toEqual([photo.id]);
    });
  });

  describe('inspections', () => {
    let lease: { unitId: string; leaseId: string; tenantId: string };
    let moveIn: InspectionDetail;

    beforeAll(async () => {
      lease = await makeLease('I-201', 30_000_000);
      await addItem(lease.unitId).expect(201);
      await addItem(lease.unitId, { category: 'FITTING', name: 'Curtain rods', quantity: 3, replacementCostCents: 600_000 }).expect(201);
      tenantOf.TENANT = lease.tenantId;
      await makeUser('TENANT', 'tenant@inspections.test', 'TENANT', lease.tenantId);
      const other = await makeLease('I-202', 30_000_000);
      await makeUser('OTHER_TENANT', 'other@inspections.test', 'TENANT', other.tenantId);
    });

    it('copies the unit inventory into a move-in and rejects a second unfinished one', async () => {
      moveIn = (await createInspection(lease.leaseId, 'MOVE_IN', '2026-01-01').expect(201)).body as InspectionDetail;
      expect(moveIn).toMatchObject({ type: 'MOVE_IN', status: 'IN_PROGRESS', unitNo: 'I-201', inspectorName: 'User MANAGER', totalDeductionCents: 0, signatures: [] });
      // Lines follow the category order (furniture first), then the name.
      expect(moveIn.lines.map((l) => [l.itemName, l.quantityExpected, l.replacementCostCents])).toEqual([
        ['Wardrobe', 1, 1_200_000],
        ['Curtain rods', 3, 600_000],
      ]);
      const res = await createInspection(lease.leaseId, 'MOVE_IN').expect(409);
      expect((res.body as { message: string }).message).toBe('An unfinished move-in inspection already exists');
      await createInspection(lease.leaseId, 'MOVE_IN', '2026-12-10', 'MAINTENANCE').expect(403);
    });

    it('edits lines without deductions on a move-in, then completes and signs it', async () => {
      const rods = moveIn.lines.find((l) => l.itemName === 'Curtain rods')!;
      const line = (await http.patch(`/api/v1/inspections/${moveIn.id}/lines/${rods.id}`).set(as('MAINTENANCE')).send({ condition: 'FAIR', deductionCents: 500 }).expect(200)).body as InspectionLine;
      expect(line).toMatchObject({ condition: 'FAIR', deductionCents: 0 });
      await http.post(`/api/v1/inspections/${moveIn.id}/lines/${rods.id}/photos`).set(as('MAINTENANCE')).attach('file', PNG, 'rods.png').expect(201);

      const early = await signInspection(moveIn.id, 'MANAGER', 'MANAGER').expect(409);
      expect((early.body as { message: string }).message).toBe('Complete the inspection before signing');
      const done = (await http.post(`/api/v1/inspections/${moveIn.id}/complete`).set(as('MAINTENANCE')).expect(200)).body as Inspection;
      expect(done.status).toBe('COMPLETED');
      await http.post(`/api/v1/inspections/${moveIn.id}/complete`).set(as('MANAGER')).expect(409);

      await signInspection(moveIn.id, 'TENANT', 'MANAGER').expect(403);
      await signInspection(moveIn.id, 'OTHER_TENANT', 'TENANT').expect(403);
      const sig = (await signInspection(moveIn.id, 'TENANT', 'TENANT').expect(201)).body as Signature;
      expect(sig).toMatchObject({ subjectType: 'INSPECTION', signerType: 'TENANT', image: { contentType: 'image/png' } });
      await signInspection(moveIn.id, 'TENANT', 'TENANT').expect(409);
      await signInspection(moveIn.id, 'MANAGER', 'MANAGER').expect(201);
      const detail = (await http.get(`/api/v1/inspections/${moveIn.id}`).set(as('TENANT')).expect(200)).body as InspectionDetail;
      expect(detail.status).toBe('SIGNED');
      expect(detail.signatures).toHaveLength(2);
      await http.patch(`/api/v1/inspections/${moveIn.id}/lines/${rods.id}`).set(as('MANAGER')).send({ condition: 'GOOD' }).expect(409);
      await http.get(`/api/v1/inspections/${moveIn.id}`).set(as('OTHER_TENANT')).expect(403);
    });

    it('scopes the list to the tenant and schedules future inspections', async () => {
      const mine = (await http.get('/api/v1/inspections').set(as('TENANT')).expect(200)).body as Paginated<Inspection>;
      expect(mine.items.map((i) => i.id)).toEqual([moveIn.id]);
      const theirs = (await http.get('/api/v1/inspections').set(as('OTHER_TENANT')).expect(200)).body as Paginated<Inspection>;
      expect(theirs.total).toBe(0);
      const future = (await createInspection(lease.leaseId, 'MOVE_OUT', '2026-12-28').expect(201)).body as InspectionDetail;
      expect(future.status).toBe('SCHEDULED');
      // The move-out starts from what the move-in found.
      expect(future.lines.find((l) => l.itemName === 'Curtain rods')?.condition).toBe('FAIR');
      const line = future.lines.find((l) => l.itemName === 'Curtain rods')!;
      const missing = (await http.patch(`/api/v1/inspections/${future.id}/lines/${line.id}`).set(as('MAINTENANCE')).send({ quantityFound: 2 }).expect(200)).body as InspectionLine;
      expect(missing.deductionCents).toBe(600_000);
      const after = (await http.get(`/api/v1/inspections/${future.id}`).set(as('MANAGER')).expect(200)).body as InspectionDetail;
      expect(after).toMatchObject({ status: 'IN_PROGRESS', totalDeductionCents: 600_000 });
      const override = (await http.patch(`/api/v1/inspections/${future.id}/lines/${line.id}`).set(as('MANAGER')).send({ deductionCents: 250_000 }).expect(200)).body as InspectionLine;
      expect(override.deductionCents).toBe(250_000);

      const compare = (await http.get(`/api/v1/inspections/${future.id}/compare`).set(as('TENANT')).expect(200)).body as InspectionComparison;
      expect(compare).toMatchObject({ moveInInspectionId: moveIn.id, moveOutInspectionId: future.id, totalSuggestedCents: 600_000, totalAppliedCents: 250_000 });
      expect(compare.lines.map((l) => [l.itemName, l.change])).toEqual([
        ['Wardrobe', 'UNCHANGED'],
        ['Curtain rods', 'MISSING'],
      ]);
      await http.get(`/api/v1/inspections/${moveIn.id}/compare`).set(as('MANAGER')).expect(422);
      await http.get(`/api/v1/inspections/${future.id}/compare`).set(as('MAINTENANCE')).expect(403);

      const pdf = await http.get(`/api/v1/inspections/${future.id}/pdf`).set(as('TENANT')).expect(200);
      expect(pdf.headers['content-type']).toContain('application/pdf');
      expect(pdf.headers['content-disposition']).toContain('inspection-I-201-move-out.pdf');
    });
  });

  describe('deposit settlements', () => {
    it('worked example A: refund Rs. 123,000.00, posted once, lease closed', async () => {
      const lease = await makeLease('S-101', 20_000_000);
      await addItem(lease.unitId).expect(201);
      await makeUser('TENANT', 'tenant-a@settlements.test', 'TENANT', lease.tenantId);
      await owe(lease.leaseId, { rent: 5_000_000, maintenance: 500_000, penalty: 1_000_000 });

      await http.post(`/api/v1/settlements/${lease.leaseId}`).set(as('MANAGER')).expect(409);
      await http.post(`/api/v1/leases/${lease.leaseId}/terminate`).set(as('MANAGER')).send({ moveOutDate: '2026-12-20', reason: 'Relocating' }).expect(200);
      const unfinished = await http.post(`/api/v1/settlements/${lease.leaseId}`).set(as('MANAGER')).expect(409);
      expect((unfinished.body as { message: string }).message).toBe('Complete the move-out inspection before calculating the settlement');
      const inspection = (await createInspection(lease.leaseId, 'MOVE_OUT').expect(201)).body as InspectionDetail;
      await http.patch(`/api/v1/inspections/${inspection.id}/lines/${inspection.lines[0].id}`).set(as('MANAGER')).send({ condition: 'DAMAGED' }).expect(200);
      await http.post(`/api/v1/inspections/${inspection.id}/complete`).set(as('MANAGER')).expect(200);

      await http.post(`/api/v1/settlements/${lease.leaseId}`).set(as('ACCOUNTANT')).expect(403);
      const draft = (await http.post(`/api/v1/settlements/${lease.leaseId}`).set(as('MANAGER')).expect(201)).body as SettlementDetail;
      expect(draft).toMatchObject({
        status: 'DRAFT',
        unitNo: 'S-101',
        depositCents: 20_000_000,
        outstandingRentCents: 5_000_000,
        penaltiesCents: 1_000_000,
        maintenanceCents: 500_000,
        damagesCents: 1_200_000,
        refundCents: 12_300_000,
        moveOutInspectionId: inspection.id,
        signatures: [],
      });

      await http.post(`/api/v1/settlements/${draft.id}/approve`).set(as('MANAGER')).expect(409);
      await http.post(`/api/v1/settlements/${draft.id}/complete`).set(as('MANAGER')).expect(409);
      await signSettlement(draft.id, 'TENANT', 'TENANT').expect(201);
      await signSettlement(draft.id, 'MANAGER', 'MANAGER').expect(201);
      const pending = (await http.get(`/api/v1/settlements/${draft.id}`).set(as('TENANT')).expect(200)).body as SettlementDetail;
      expect(pending.status).toBe('PENDING_APPROVAL');
      // Recalculating while pending keeps the signatures.
      const recalculated = (await http.post(`/api/v1/settlements/${lease.leaseId}`).set(as('MANAGER')).expect(201)).body as SettlementDetail;
      expect(recalculated).toMatchObject({ id: draft.id, status: 'PENDING_APPROVAL', refundCents: 12_300_000 });
      expect(recalculated.signatures).toHaveLength(2);

      const approved = (await http.post(`/api/v1/settlements/${draft.id}/approve`).set(as('MANAGER')).expect(200)).body as SettlementDetail;
      expect(approved).toMatchObject({ status: 'APPROVED', approvedByName: 'User MANAGER' });
      await http.post(`/api/v1/settlements/${lease.leaseId}`).set(as('MANAGER')).expect(409);
      await signSettlement(draft.id, 'SUPER_ADMIN', 'MANAGER').expect(409);

      const [first, second] = await Promise.all([
        http.post(`/api/v1/settlements/${draft.id}/complete`).set(as('ACCOUNTANT')),
        http.post(`/api/v1/settlements/${draft.id}/complete`).set(as('MANAGER')),
      ]);
      expect([first.status, second.status].sort()).toEqual([200, 409]);
      const done = (first.status === 200 ? first.body : second.body) as SettlementDetail;
      expect(done.status).toBe('COMPLETED');
      expect(done.completedAt).not.toBeNull();

      const payments = await prisma.payment.findMany({ where: { leaseId: lease.leaseId }, include: { receipt: true } });
      expect(payments.map((p) => [p.method, Number(p.amount), p.receipt])).toEqual([['DEPOSIT_ADJUSTMENT', 77_000, null]]);
      const ledger = await prisma.ledgerEntry.findMany({ where: { leaseId: lease.leaseId, sourceType: 'SETTLEMENT' }, orderBy: { seq: 'asc' } });
      expect(ledger.map((e) => [e.description, Number(e.debit), Number(e.credit)])).toEqual([
        ['Damage charges from move-out inspection', 12_000, 0],
        ['Security deposit balance returned', 0, 123_000],
        ['Deposit refund paid to tenant', 123_000, 0],
      ]);
      const last = await prisma.ledgerEntry.findFirstOrThrow({ where: { leaseId: lease.leaseId }, orderBy: { seq: 'desc' } });
      expect(Number(last.balanceAfter)).toBe(0);

      const [leaseRow, unit, tenant] = await Promise.all([
        prisma.lease.findUniqueOrThrow({ where: { id: lease.leaseId } }),
        prisma.unit.findUniqueOrThrow({ where: { id: lease.unitId } }),
        prisma.tenant.findUniqueOrThrow({ where: { id: lease.tenantId } }),
      ]);
      expect([leaseRow.status, unit.status, tenant.status]).toEqual(['CLOSED', 'VACANT', 'FORMER']);

      const email = await prisma.notification.findFirstOrThrow({ where: { event: 'SETTLEMENT_STATEMENT', channel: 'EMAIL', tenantId: lease.tenantId } });
      expect(email.body).toContain('Outcome: refund of Rs. 123,000.00');
      // The statement PDF travels as an attachment, not as a link that expires.
      expect(email.body).not.toContain('/api/v1/files/');
      const attached = await prisma.file.findUniqueOrThrow({ where: { id: email.attachmentFileId! } });
      expect(attached).toMatchObject({ name: 'settlement-S-101.pdf', contentType: 'application/pdf' });

      const pdf = await http.get(`/api/v1/settlements/${draft.id}/statement/pdf`).set(as('TENANT')).expect(200);
      expect(pdf.headers['content-disposition']).toContain('settlement-S-101.pdf');
      const audit = await prisma.auditLog.findMany({ where: { entityId: draft.id }, orderBy: { createdAt: 'asc' } });
      expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['SETTLE', 'SIGN', 'APPROVE']));
    });

    it('worked example B: balance due Rs. 40,000.00, the whole deposit applied, no refund', async () => {
      const lease = await makeLease('S-102', 10_000_000);
      await owe(lease.leaseId, { rent: 12_000_000, penalty: 2_000_000 });
      await moveOut(lease.leaseId);
      const draft = (await http.post(`/api/v1/settlements/${lease.leaseId}`).set(as('SUPER_ADMIN')).expect(201)).body as SettlementDetail;
      expect(draft).toMatchObject({ outstandingRentCents: 12_000_000, penaltiesCents: 2_000_000, damagesCents: 0, refundCents: -4_000_000 });
      await signSettlement(draft.id, 'MANAGER', 'TENANT').expect(201);
      await signSettlement(draft.id, 'MANAGER', 'MANAGER').expect(201);
      await http.post(`/api/v1/settlements/${draft.id}/approve`).set(as('MANAGER')).expect(200);
      await http.post(`/api/v1/settlements/${draft.id}/complete`).set(as('ACCOUNTANT')).expect(200);

      const payment = await prisma.payment.findFirstOrThrow({ where: { leaseId: lease.leaseId } });
      expect([payment.method, Number(payment.amount)]).toEqual(['DEPOSIT_ADJUSTMENT', 100_000]);
      const penalty = await prisma.penalty.findFirstOrThrow({ where: { leaseId: lease.leaseId } });
      expect(penalty.status).toBe('PAID');
      const invoice = await prisma.invoice.findFirstOrThrow({ where: { leaseId: lease.leaseId } });
      expect(Number(invoice.amount) - Number(invoice.paid)).toBe(40_000);
      const last = await prisma.ledgerEntry.findFirstOrThrow({ where: { leaseId: lease.leaseId }, orderBy: { seq: 'desc' } });
      expect(Number(last.balanceAfter)).toBe(40_000);
      const refunds = await prisma.ledgerEntry.count({ where: { leaseId: lease.leaseId, description: 'Deposit refund paid to tenant' } });
      expect(refunds).toBe(0);
      const email = await prisma.notification.findFirstOrThrow({ where: { event: 'SETTLEMENT_STATEMENT', channel: 'EMAIL', tenantId: lease.tenantId } });
      expect(email.body).toContain('Outcome: balance due of Rs. 40,000.00');
    });

    it('lists settlements with filters and tenant scope, and closes signatures after approval', async () => {
      const list = (await http.get('/api/v1/settlements').query({ status: 'COMPLETED' }).set(as('ACCOUNTANT')).expect(200)).body as Paginated<DepositSettlement>;
      expect(list.items.map((s) => s.unitNo).sort()).toEqual(['S-101', 'S-102']);
      const search = (await http.get('/api/v1/settlements').query({ search: 's-102' }).set(as('MANAGER')).expect(200)).body as Paginated<DepositSettlement>;
      expect(search.items.map((s) => s.unitNo)).toEqual(['S-102']);
      const mine = (await http.get('/api/v1/settlements').set(as('TENANT')).expect(200)).body as Paginated<DepositSettlement>;
      expect(mine.items.map((s) => s.unitNo)).toEqual(['S-101']);
      await http.get(`/api/v1/settlements/${search.items[0].id}`).set(as('TENANT')).expect(403);
      await http.get('/api/v1/settlements').set(as('MAINTENANCE')).expect(403);
      const closed = await signSettlement(search.items[0].id, 'MANAGER', 'MANAGER').expect(409);
      expect((closed.body as { message: string }).message).toBe('The settlement is no longer open for signatures');
      await http.post('/api/v1/settlements/00000000-0000-4000-8000-000000000000/approve').set(as('MANAGER')).expect(404);
    });
  });
});
