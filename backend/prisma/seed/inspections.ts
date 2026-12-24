/**
 * Inventory, inspections and deposit settlements (handover 9.3 and 9.5). Inventory is written up
 * front. Move-in inspections are historic. Move-outs and settlements run inside the history replay,
 * through the real SettlementEngine, so the deposit adjustments land in the ledger on their day.
 *
 * Settlement scenarios: 29 and 30 COMPLETED (refund and balance due), 22 APPROVED, 25 with the
 * move-out inspection still IN_PROGRESS and no settlement, 8 (tenant2@rms.lk) a DRAFT signed by
 * the manager only.
 */
import type { InventoryCategory, ItemCondition, PrismaClient, SignatureSubject, SignerType, UnitType } from '@prisma/client';
import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import type { BillingEngine } from '../../src/billing/billing-engine';
import { formatLkr, fromCents, toCents } from '../../src/common/money/money';
import { addDays, colomboAt, dbDate } from '../../src/common/time/dates';
import type { ObjectStore } from '../../src/files/object-store';
import { copyInventoryLines, recalcInspection } from '../../src/inventory/inspection-lines';
import { damageDeduction } from '../../src/inventory/inspection-rules';
import type { Notifier } from '../../src/notifications/notifier';
import { SettlementEngine } from '../../src/settlements/settlement-engine';
import type { ReplayHooks } from './operations';
import type { SeededLease } from './portfolio';
import { Rng, storeFile } from './portfolio';

type Db = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0] | PrismaClient;

// ---------------------------------------------------------------------------------------
// Images: small real PNGs, so the files open like the ones the API stores.

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(width: number, height: number, pixel: (x: number, y: number) => [number, number, number]): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      const at = y * (width * 3 + 1) + 1 + x * 3;
      raw[at] = r;
      raw[at + 1] = g;
      raw[at + 2] = b;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(2, 9);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const seedOf = (text: string) => createHash('sha256').update(text).digest().readUInt32BE(0);

/** A navy pen stroke on white, shaped by the signer's name. */
export function signaturePng(name: string): Buffer {
  const s = seedOf(name);
  const a = 6 + (s % 9);
  const f = 0.03 + ((s >> 8) % 20) / 1000;
  return png(240, 80, (x, y) => {
    const line = 40 + a * Math.sin(x * f + (s % 7)) + 6 * Math.sin(x * f * 3.1);
    return x > 14 && x < 226 && Math.abs(y - line) < 1.6 ? [27, 42, 74] : [255, 255, 255];
  });
}

/** A soft two tone placeholder photo, different per caption. */
function photoPng(caption: string): Buffer {
  const s = seedOf(caption);
  const base: [number, number, number] = [120 + (s % 100), 110 + ((s >> 8) % 100), 100 + ((s >> 16) % 100)];
  return png(160, 120, (x, y) => {
    const shade = (x + y) % 40 < 20 ? 0 : 18;
    return y > 90 ? [245, 166, 35] : [base[0] - shade, base[1] - shade, base[2] - shade];
  });
}

// ---------------------------------------------------------------------------------------
// Inventory (handover 9.3)

interface ItemSpec {
  category: InventoryCategory;
  name: string;
  quantity: number;
  costRupees: number;
}

function specsFor(unit: { bedrooms: number; type: UnitType }): ItemSpec[] {
  const beds = Math.max(1, unit.bedrooms);
  const specs: ItemSpec[] = [
    { category: 'KEY', name: 'Main door key', quantity: 3, costRupees: 1500 },
    { category: 'KEY', name: 'Mailbox key', quantity: 1, costRupees: 500 },
    { category: 'FIXTURE', name: 'Ceiling fan', quantity: beds + 1, costRupees: 14000 },
    { category: 'FITTING', name: 'LED light fittings', quantity: 4 + 2 * beds, costRupees: 2500 },
    { category: 'FITTING', name: 'Curtain rods and rings', quantity: beds + 1, costRupees: 6000 },
    { category: 'FIXTURE', name: 'Kitchen sink with tap', quantity: 1, costRupees: 28000 },
    { category: 'FIXTURE', name: 'Bathroom set (WC, basin, shower)', quantity: unit.bedrooms >= 2 ? 2 : 1, costRupees: 85000 },
    { category: 'APPLIANCE', name: 'Water heater (geyser)', quantity: 1, costRupees: 45000 },
    { category: 'APPLIANCE', name: 'Refrigerator', quantity: 1, costRupees: 120000 },
    { category: 'APPLIANCE', name: 'Gas cooker with regulator', quantity: 1, costRupees: 38000 },
    { category: 'APPLIANCE', name: 'Air conditioner (split)', quantity: beds, costRupees: 165000 },
    { category: 'FURNITURE', name: 'Bed with mattress', quantity: beds, costRupees: 95000 },
    { category: 'FURNITURE', name: 'Wardrobe', quantity: beds, costRupees: 70000 },
  ];
  if (unit.type !== 'STUDIO') specs.push({ category: 'FURNITURE', name: 'Sofa set (3+1+1)', quantity: 1, costRupees: 150000 });
  if (unit.bedrooms >= 2) {
    specs.push(
      { category: 'FURNITURE', name: 'Dining table with chairs', quantity: 1, costRupees: 110000 },
      { category: 'APPLIANCE', name: 'Washing machine', quantity: 1, costRupees: 95000 },
    );
  }
  return specs;
}

const REMARKS = ['Minor scratches on surface', 'Serviced in 2025', 'Replaced after previous tenant', 'Slight wear at edges', 'Working, noisy at high speed'];

function pickCondition(rng: Rng): ItemCondition {
  const roll = rng.next();
  if (roll < 0.25) return 'NEW';
  if (roll < 0.8) return 'GOOD';
  if (roll < 0.95) return 'FAIR';
  return 'POOR';
}

async function seedInventory(prisma: PrismaClient, createdAt: Date): Promise<number> {
  const rng = new Rng(20261208);
  const units = await prisma.unit.findMany({ orderBy: { unitNo: 'asc' }, select: { id: true, bedrooms: true, type: true } });
  const rows = units.flatMap((unit) =>
    specsFor(unit).map((spec) => {
      const condition = pickCondition(rng);
      return {
        unitId: unit.id,
        category: spec.category,
        name: spec.name,
        quantity: spec.quantity,
        condition,
        remarks: condition === 'FAIR' || condition === 'POOR' ? rng.pick(REMARKS) : null,
        replacementCost: fromCents(spec.costRupees * 100),
        createdAt,
      };
    }),
  );
  await prisma.inventoryItem.createMany({ data: rows });
  return rows.length;
}

// ---------------------------------------------------------------------------------------

interface Damage {
  item: string;
  patch: { condition?: ItemCondition; missing?: number; remarks?: string };
  caption: string;
}

interface MoveOutPlan {
  index: number;
  damage: Damage[];
  /** Days after move out. `null` stops the flow at that stage. */
  calculate: number;
  approve: number | null;
  complete: number | null;
}

const MOVE_INS = [22, 25, 29, 30, 0, 1, 3, 7, 10, 12, 15, 18];

const MOVE_OUTS: MoveOutPlan[] = [
  {
    index: 29,
    damage: [
      { item: 'Wardrobe', patch: { condition: 'DAMAGED', remarks: 'Door off its hinge' }, caption: 'Wardrobe door off hinge' },
      { item: 'Curtain rods', patch: { missing: 1, remarks: 'One rod missing' }, caption: 'Missing curtain rod' },
    ],
    calculate: 3,
    approve: 6,
    complete: 9,
  },
  {
    index: 30,
    damage: [
      { item: 'Refrigerator', patch: { condition: 'DAMAGED', remarks: 'Door seal torn' }, caption: 'Refrigerator door seal torn' },
      { item: 'Main door key', patch: { missing: 2, remarks: 'Only one key returned' }, caption: '' },
    ],
    calculate: 3,
    approve: 7,
    complete: 12,
  },
  {
    index: 22,
    damage: [{ item: 'Air conditioner', patch: { condition: 'DAMAGED', remarks: 'Indoor unit casing cracked' }, caption: 'AC indoor unit cracked' }],
    calculate: 3,
    approve: 11,
    complete: null,
  },
];

const TENANT_IP = '10.0.4.50';
const MANAGER_IP = '10.0.4.21';

export interface InspectionSeedResult {
  items: number;
}

/**
 * Seeds the inventory and the move-in inspections now, and registers move-outs and settlements on
 * the replay days. Call before the day loop.
 */
export async function planInspections(
  prisma: PrismaClient,
  opts: { today: string; notifyFrom: string; leases: SeededLease[]; store: ObjectStore; engine: BillingEngine; notifier: Notifier; hooks: ReplayHooks },
): Promise<InspectionSeedResult> {
  const { today, hooks } = opts;
  const settlements = new SettlementEngine(opts.engine);
  const manager = await prisma.user.findUniqueOrThrow({ where: { email: 'manager@rms.lk' }, select: { id: true, name: true } });
  const accountant = await prisma.user.findUniqueOrThrow({ where: { email: 'accountant@rms.lk' }, select: { id: true } });
  const technician = await prisma.user.findFirstOrThrow({ where: { role: 'MAINTENANCE' }, orderBy: { email: 'asc' }, select: { id: true } });
  const byIndex = new Map(opts.leases.map((l) => [l.index, l]));
  const leaseRows = new Map(
    (
      await prisma.lease.findMany({
        where: { id: { in: opts.leases.map((l) => l.id) } },
        select: { id: true, unitId: true, startDate: true, tenant: { select: { fullName: true } } },
      })
    ).map((l) => [l.id, l]),
  );
  const leaseOf = (index: number) => {
    const seeded = byIndex.get(index);
    if (!seeded) throw new Error(`Seed: no lease for tenant ${index}`);
    return { ...seeded, ...leaseRows.get(seeded.id)! };
  };

  const items = await seedInventory(prisma, colomboAt(addDays(today, -800), '10:00:00'));

  // Helpers ---------------------------------------------------------------------------
  const image = async (db: Db, name: string, bytes: Buffer, by: string, at: Date) =>
    db.file.create({ data: await storeFile(opts.store, name, bytes, by, at, 'image/png') });

  const sign = async (db: Db, subjectType: SignatureSubject, subjectId: string, signerType: SignerType, signerName: string, at: Date) => {
    const bytes = signaturePng(signerName);
    const file = await image(db, `signature-${subjectType.toLowerCase()}-${signerType.toLowerCase()}.png`, bytes, manager.id, at);
    await db.signature.create({
      data: {
        subjectType,
        subjectId,
        signerType,
        signerName,
        fileId: file.id,
        signedAt: at,
        ip: signerType === 'TENANT' ? TENANT_IP : MANAGER_IP,
        userAgent: signerType === 'TENANT' ? 'Mozilla/5.0 (Linux; Android 14) Mobile Safari/537.36' : 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile/15E148',
        sha256: createHash('sha256').update(bytes).digest('hex'),
      },
    });
  };

  const create = async (db: Db, leaseIndex: number, type: 'MOVE_IN' | 'MOVE_OUT', date: string, inspectorId: string, notes: string, at: Date) => {
    const lease = leaseOf(leaseIndex);
    const inspection = await db.inspection.create({
      data: { leaseId: lease.id, unitId: lease.unitId, type, date: dbDate(date), inspectorId, status: 'IN_PROGRESS', notes, createdAt: at },
    });
    await copyInventoryLines(db, inspection);
    return inspection;
  };

  const photograph = async (db: Db, lineId: string, caption: string, at: Date) => {
    const file = await image(db, `${caption}.png`, photoPng(caption), manager.id, at);
    await db.inspectionLinePhoto.create({ data: { lineId, fileId: file.id, createdAt: at } });
  };

  const damage = async (db: Db, inspectionId: string, d: Damage, at: Date) => {
    const line = await db.inspectionLine.findFirst({ where: { inspectionId, itemName: { startsWith: d.item } } });
    if (!line) return;
    const condition = d.patch.condition ?? line.condition;
    const quantityFound = Math.max(0, line.quantityFound - (d.patch.missing ?? 0));
    const deduction = damageDeduction({ quantityExpected: line.quantityExpected, quantityFound, condition, replacementCostCents: toCents(line.replacementCost) });
    await db.inspectionLine.update({ where: { id: line.id }, data: { condition, quantityFound, remarks: d.patch.remarks ?? line.remarks, deduction: fromCents(deduction) } });
    if (d.caption) await photograph(db, line.id, d.caption, at);
  };

  const complete = async (db: Db, id: string) => {
    await db.inspection.update({ where: { id }, data: { status: 'COMPLETED' } });
    const row = await db.inspection.findUniqueOrThrow({ where: { id }, select: { type: true } });
    await recalcInspection(db, id, row.type, false);
  };

  const signBoth = async (db: Db, subjectType: SignatureSubject, id: string, tenantName: string, at: Date) => {
    await sign(db, subjectType, id, 'TENANT', tenantName, at);
    await sign(db, subjectType, id, 'MANAGER', manager.name, at);
    if (subjectType === 'INSPECTION') await db.inspection.update({ where: { id }, data: { status: 'SIGNED' } });
    else await db.depositSettlement.update({ where: { id }, data: { status: 'PENDING_APPROVAL' } });
  };

  // Move-ins: historic, at the lease start, condition as the inventory recorded it then.
  for (const index of MOVE_INS) {
    const lease = leaseOf(index);
    const start = lease.startDate.toISOString().slice(0, 10);
    const at = colomboAt(start, '14:00:00');
    const inspection = await create(prisma, index, 'MOVE_IN', start, manager.id, 'Unit handed over clean, keys issued.', at);
    const lines = await prisma.inspectionLine.findMany({ where: { inspectionId: inspection.id }, orderBy: { position: 'asc' }, take: 3 });
    for (const line of lines) await photograph(prisma, line.id, `${line.itemName} (move-in)`, at);
    await complete(prisma, inspection.id);
    const signedAt = colomboAt(start, '15:00:00');
    // The demo tenant (tenant@rms.lk) has not signed their move-in yet: it waits on their signature.
    if (index === 0) await sign(prisma, 'INSPECTION', inspection.id, 'MANAGER', manager.name, signedAt);
    else await signBoth(prisma, 'INSPECTION', inspection.id, lease.tenant.fullName, signedAt);
  }

  // Move-outs that run to a settlement ------------------------------------------------
  for (const plan of MOVE_OUTS) {
    const lease = leaseOf(plan.index);
    if (!lease.moveOutDate) continue;
    const moveOut = lease.moveOutDate;
    hooks.on(moveOut, async () => {
      await prisma.$transaction(async (tx) => {
        const at = hooks.sendAt(moveOut, '10:00:00');
        const inspection = await create(tx, plan.index, 'MOVE_OUT', moveOut, manager.id, 'Move-out inspection with tenant present.', at);
        for (const d of plan.damage) await damage(tx, inspection.id, d, at);
        await complete(tx, inspection.id);
        await signBoth(tx, 'INSPECTION', inspection.id, lease.tenant.fullName, hooks.sendAt(moveOut, '15:30:00'));
      });
    });
    const calcDay = addDays(moveOut, plan.calculate);
    hooks.on(calcDay, async () => {
      await prisma.$transaction(async (tx) => {
        const id = await settlements.calculate(tx, lease.id, calcDay, hooks.sendAt(calcDay, '11:00:00'));
        await signBoth(tx, 'SETTLEMENT', id, lease.tenant.fullName, hooks.sendAt(calcDay, '15:30:00'));
      });
    });
    if (plan.approve !== null) {
      const day = addDays(moveOut, plan.approve);
      hooks.on(day, async () => {
        await prisma.$transaction(async (tx) => {
          const s = await tx.depositSettlement.findUniqueOrThrow({ where: { leaseId: lease.id }, select: { id: true } });
          await settlements.approve(tx, s.id, manager.id, hooks.sendAt(day, '14:00:00'));
        });
      });
    }
    if (plan.complete !== null) {
      const day = addDays(moveOut, plan.complete);
      hooks.on(day, async () => {
        await prisma.$transaction(async (tx) => {
          const s = await tx.depositSettlement.findUniqueOrThrow({ where: { leaseId: lease.id }, select: { id: true } });
          const at = hooks.sendAt(day, '16:00:00');
          const done = await settlements.complete(tx, s.id, { userId: accountant.id, today: day, at });
          if (day >= opts.notifyFrom) {
            await opts.notifier.notifyTenant(tx, {
              event: 'SETTLEMENT_STATEMENT',
              tenantId: done.tenantId,
              vars: { unit_no: done.unitNo, refund: formatLkr(Math.abs(done.refundCents)), outcome: done.refundCents >= 0 ? 'refund' : 'balance due' },
              related: { type: 'SETTLEMENT', id: s.id },
              date: day,
              at,
              delivered: true,
            });
          }
        });
      });
    }
  }

  // Tenant 25 (B-303) gave notice: the move-out walkthrough is under way, no settlement yet.
  const yesterday = addDays(today, -1);
  hooks.on(yesterday, async () => {
    await prisma.$transaction(async (tx) => {
      const at = hooks.sendAt(yesterday, '10:00:00');
      const inspection = await create(tx, 25, 'MOVE_OUT', yesterday, technician.id, 'Walkthrough started, bedrooms done.', at);
      await damage(tx, inspection.id, { item: 'Bed with mattress', patch: { condition: 'FAIR', remarks: 'Mattress sagging' }, caption: '' }, at);
      await damage(tx, inspection.id, { item: 'Wardrobe', patch: { condition: 'FAIR' }, caption: '' }, at);
    });
  });

  // Tenant 8 (tenant2@rms.lk, A-304): move-out signed by both, the settlement waits on the tenant.
  hooks.on(today, async () => {
    await prisma.$transaction(async (tx) => {
      const lease = leaseOf(8);
      const inspection = await create(tx, 8, 'MOVE_OUT', today, manager.id, 'Move-out inspection with tenant present.', hooks.sendAt(today, '09:30:00'));
      await complete(tx, inspection.id);
      await signBoth(tx, 'INSPECTION', inspection.id, lease.tenant.fullName, hooks.sendAt(today, '10:30:00'));
      const id = await settlements.calculate(tx, lease.id, today, hooks.sendAt(today, '11:00:00'));
      await sign(tx, 'SETTLEMENT', id, 'MANAGER', manager.name, hooks.sendAt(today, '11:05:00'));
    });
  });

  return { items };
}
