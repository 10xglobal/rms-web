/**
 * Maintenance jobs and expenses for the seed (handover 9.5). Jobs are replayed inside the billing
 * history through the real MaintenanceEngine, so a chargeable job's invoice is issued, paid and
 * posted to the ledger on the day it happened, and a non chargeable job posts its Repairs expense.
 */
import type { MaintenancePriority, MaintenanceStatus, PrismaClient } from '@prisma/client';
import type { BillingEngine } from '../../src/billing/billing-engine';
import { fromCents, toCents } from '../../src/common/money/money';
import { DocumentSequenceService } from '../../src/common/sequences/document-sequence.service';
import { addDays, addPeriods, colomboAt, dbDate, monthOf } from '../../src/common/time/dates';
import type { ObjectStore } from '../../src/files/object-store';
import { MaintenanceEngine } from '../../src/maintenance/maintenance-engine';
import type { Notifier } from '../../src/notifications/notifier';
import type { SeededLease } from './portfolio';
import { Rng, simplePdf, storeFile } from './portfolio';

interface JobTemplate {
  title: string;
  description: string;
  priority: MaintenancePriority;
  /** [description, quantity, unit cost in rupees] */
  labour: [string, number, number];
  material: [string, number, number];
}

const JOB_TEMPLATES: JobTemplate[] = [
  { title: 'Leaking kitchen tap', description: 'Water dripping under the kitchen sink mixer.', priority: 'MEDIUM', labour: ['Plumber labour', 1, 3500], material: ['Mixer tap cartridge', 1, 4800] },
  { title: 'Air conditioner not cooling', description: 'Split AC runs but the room does not cool.', priority: 'HIGH', labour: ['AC technician visit', 1, 6000], material: ['Refrigerant gas top up', 1, 9500] },
  { title: 'Water heater replacement', description: 'Geyser tripped and will not heat.', priority: 'MEDIUM', labour: ['Installation', 1, 5000], material: ['Instant water heater 3.5kW', 1, 38000] },
  { title: 'Blocked bathroom drain', description: 'Water drains slowly in the shower area.', priority: 'LOW', labour: ['Plumber labour', 1, 4000], material: ['Drain cleaning chemicals', 1, 1200] },
  { title: 'Electrical short circuit in bedroom', description: 'Sockets in the main bedroom trip the breaker.', priority: 'URGENT', labour: ['Electrician labour', 2, 4500], material: ['MCB and wiring', 1, 7800] },
  { title: 'Door lock replacement', description: 'Main door lock is jammed.', priority: 'MEDIUM', labour: ['Locksmith', 1, 3000], material: ['Mortise lock set', 1, 8500] },
  { title: 'Repaint after water seepage', description: 'Ceiling patch and wall stains after seepage.', priority: 'LOW', labour: ['Painter labour', 3, 6000], material: ['Emulsion paint 4L', 3, 7200] },
  { title: 'Ceiling fan not working', description: 'Living room fan hums but does not turn.', priority: 'LOW', labour: ['Electrician', 1, 2500], material: ['Fan capacitor', 1, 1400] },
  { title: 'Intercom fault', description: 'Door intercom has no audio.', priority: 'LOW', labour: ['Technician', 1, 3500], material: ['Intercom handset', 1, 6800] },
  { title: 'Gas cooker regulator leak', description: 'Smell of gas near the regulator.', priority: 'HIGH', labour: ['Technician', 1, 2500], material: ['Gas regulator', 1, 4200] },
];

const CHARGEABLE_TEMPLATES: JobTemplate[] = [
  { title: 'Broken bathroom mirror (tenant damage)', description: 'Mirror cracked, reported by tenant.', priority: 'LOW', labour: ['Glass fitter', 1, 3000], material: ['Mirror 24x36 inch', 1, 11500] },
  { title: 'Damaged wardrobe door (tenant damage)', description: 'Hinge torn out of the wardrobe door.', priority: 'LOW', labour: ['Carpenter', 1, 4500], material: ['Hinges and panel repair', 1, 9800] },
  { title: 'Drain blocked by misuse (tenant)', description: 'Kitchen drain blocked with grease and waste.', priority: 'LOW', labour: ['Plumber labour', 1, 4500], material: ['Jetting and cleaning', 1, 6000] },
  { title: 'Cracked cooker glass top (tenant damage)', description: 'Glass top cracked by impact.', priority: 'MEDIUM', labour: ['Technician', 1, 2500], material: ['Glass hob top', 1, 21500] },
];

const REFURBISHMENT_TEMPLATES: JobTemplate[] = [
  { title: 'Bathroom refurbishment', description: 'Retile, new fittings and waterproofing before re-letting.', priority: 'MEDIUM', labour: ['Tiler and plumber', 6, 6500], material: ['Tiles, sanitaryware and fittings', 1, 142000] },
  { title: 'Water seepage repair and repaint', description: 'Fix the seepage source then repaint two rooms.', priority: 'HIGH', labour: ['Waterproofing and painting crew', 8, 6000], material: ['Waterproofing compound and paint', 1, 56000] },
  { title: 'Rewiring and AC replacement', description: 'Replace old wiring and install a new split AC.', priority: 'HIGH', labour: ['Electrician and AC installer', 5, 7000], material: ['Wiring, breaker box and AC unit', 1, 205000] },
];

/** Leases (by portfolio index) whose tenants caused the four chargeable damages. All punctual payers. */
const DAMAGE_LEASES = [3, 7, 12, 21];
/** Statuses of the three most recent routine jobs. */
const RECENT_STATUSES: MaintenanceStatus[] = ['REQUESTED', 'APPROVED', 'REQUESTED'];

const STATUS_WORDS: Partial<Record<MaintenanceStatus, string>> = {
  APPROVED: 'assigned to a technician',
  IN_PROGRESS: 'in progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
};

export interface ReplayHooks {
  /** Runs `fn` during the replay of `date` (after rent revisions, before penalties). */
  on(date: string, fn: () => Promise<void>): void;
  /** Plans a payment of `amountCents` on `date` (null pays everything payable). */
  plan(date: string, item: { leaseId: string; amountCents: number | null }): void;
  /** A message moment on a replayed day, never later than now. */
  sendAt(date: string, time: string): Date;
}

/**
 * Registers the 29 seed jobs on the replay (21 COMPLETED, 3 IN_PROGRESS, 1 APPROVED, 3 REQUESTED,
 * 1 CANCELLED). Each job is created on its reported day, its costs added, and completion runs as a
 * separate event on the day the work finished.
 */
export async function planMaintenance(
  prisma: PrismaClient,
  opts: {
    today: string;
    notifyFrom: string;
    leases: SeededLease[];
    engine: BillingEngine;
    notifier: Notifier;
    hooks: ReplayHooks;
  },
): Promise<void> {
  const { today, hooks } = opts;
  const maintenance = new MaintenanceEngine(opts.engine, new DocumentSequenceService());
  const rng = new Rng(20261207);
  const manager = await prisma.user.findUniqueOrThrow({ where: { email: 'manager@rms.lk' }, select: { id: true } });
  const technicians = await prisma.user.findMany({ where: { role: 'MAINTENANCE' }, orderBy: { email: 'asc' }, select: { id: true } });
  const tenantUser = await prisma.user.findUniqueOrThrow({ where: { email: 'tenant@rms.lk' }, select: { id: true, tenantId: true } });

  const leaseRows = await prisma.lease.findMany({
    where: { id: { in: opts.leases.map((l) => l.id) } },
    select: { id: true, unitId: true, tenantId: true },
  });
  const byId = new Map(leaseRows.map((l) => [l.id, l]));
  const active = opts.leases.filter((l) => l.finalStatus === 'ACTIVE').sort((a, b) => a.index - b.index);
  const unitOf = (index: number) => byId.get(opts.leases.find((l) => l.index === index)!.id)!.unitId;
  const demoLease = leaseRows.find((l) => l.tenantId === tenantUser.tenantId && active.some((a) => a.id === l.id));
  if (!demoLease) throw new Error('Seed: the demo tenant has no active lease');
  const refurbUnits = await prisma.unit.findMany({ where: { status: 'MAINTENANCE' }, orderBy: { unitNo: 'asc' }, select: { id: true } });

  const add = (job: {
    reported: string;
    unitId: string;
    template: JobTemplate;
    status: MaintenanceStatus;
    chargeable?: boolean;
    assigneeId?: string | null;
    requestedById?: string;
    daysToComplete?: number;
  }) => {
    const doneOn = addDays(job.reported, job.daysToComplete ?? rng.int(1, 9));
    const completeOn = doneOn > today ? today : doneOn;
    const assigneeId = job.status === 'REQUESTED' ? null : (job.assigneeId ?? rng.pick(technicians).id);
    let jobId = '';
    hooks.on(job.reported, async () => {
      const reportedAt = hooks.sendAt(job.reported, '11:15:00');
      await prisma.$transaction(async (tx) => {
        jobId = await maintenance.createJob(tx, {
          unitId: job.unitId,
          title: job.template.title,
          description: job.template.description,
          priority: job.template.priority,
          chargeableToTenant: job.chargeable ?? false,
          assignedToId: assigneeId,
          requestedById: job.requestedById ?? manager.id,
          reportedAt,
        });
        // Leases are created up front, so link the one that had started when the fault was reported.
        const lease = await tx.lease.findFirst({
          where: { unitId: job.unitId, status: { in: ['ACTIVE', 'MOVE_OUT'] }, startDate: { lte: dbDate(job.reported) } },
          orderBy: { startDate: 'desc' },
          select: { id: true },
        });
        await tx.maintenanceJob.update({
          where: { id: jobId },
          data: { leaseId: lease?.id ?? null, chargeableToTenant: lease ? (job.chargeable ?? false) : false },
        });
        const lineAt = new Date(reportedAt.getTime() + 60 * 60_000);
        const [labour, material] = [job.template.labour, job.template.material];
        if (job.status === 'COMPLETED' || job.status === 'IN_PROGRESS') {
          await maintenance.addCostLine(tx, jobId, { type: 'LABOUR', description: labour[0], quantity: labour[1], unitCostCents: labour[2] * 100 }, lineAt);
        }
        if (job.status === 'COMPLETED') {
          await maintenance.addCostLine(tx, jobId, { type: 'MATERIAL', description: material[0], quantity: material[1], unitCostCents: material[2] * 100 }, lineAt);
        }
        if (job.status === 'IN_PROGRESS' || job.status === 'CANCELLED') {
          await tx.maintenanceJob.update({ where: { id: jobId }, data: { status: job.status } });
        }
      });
    });
    if (job.status !== 'COMPLETED') return;
    hooks.on(completeOn, async () => {
      const at = hooks.sendAt(completeOn, '16:45:00');
      await prisma.$transaction(async (tx) => {
        const result = await maintenance.complete(tx, jobId, { at, today: completeOn, userId: manager.id });
        if (result.invoiceId) {
          const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: result.invoiceId }, select: { leaseId: true, amount: true } });
          const payOn = addDays(completeOn, rng.int(3, 10));
          hooks.plan(payOn > today ? today : payOn, { leaseId: invoice.leaseId, amountCents: toCents(invoice.amount) });
        }
        const done = await tx.maintenanceJob.findUniqueOrThrow({ where: { id: jobId }, select: { lease: { select: { tenantId: true } } } });
        if (done.lease && completeOn >= opts.notifyFrom) {
          const unit = await tx.unit.findUniqueOrThrow({ where: { id: job.unitId }, select: { unitNo: true } });
          await opts.notifier.notifyTenant(tx, {
            event: 'MAINTENANCE_UPDATE',
            tenantId: done.lease.tenantId,
            vars: { unit_no: unit.unitNo, status: STATUS_WORDS.COMPLETED! },
            related: { type: 'MAINTENANCE_JOB', id: jobId },
            date: completeOn,
            at,
            delivered: true,
            dedupeTag: 'COMPLETED',
          });
        }
      });
    });
  };

  // 20 routine jobs over the year: 3 recent open ones, one cancelled, the rest completed.
  const routineUnits = active.filter((l) => l.id !== demoLease.id && !DAMAGE_LEASES.includes(l.index));
  for (let n = 0; n < 20; n++) {
    const daysAgo = n < 3 ? rng.int(1, 9) : rng.int(12, 340);
    add({
      reported: addDays(today, -daysAgo),
      unitId: byId.get(rng.pick(routineUnits).id)!.unitId,
      template: JOB_TEMPLATES[n % JOB_TEMPLATES.length],
      status: n < 3 ? RECENT_STATUSES[n] : n === 10 ? 'CANCELLED' : 'COMPLETED',
    });
  }
  // Tenant damage, charged and invoiced.
  for (const [n, index] of DAMAGE_LEASES.entries()) {
    add({
      reported: addDays(today, -rng.int(25 + n * 20, 60 + n * 55)),
      unitId: unitOf(index),
      template: CHARGEABLE_TEMPLATES[n],
      status: 'COMPLETED',
      chargeable: true,
    });
  }
  // The demo tenant: one completed fix and one open request raised from the portal.
  add({ reported: addDays(today, -75), unitId: demoLease.unitId, template: JOB_TEMPLATES[7], status: 'COMPLETED', assigneeId: technicians[0].id, requestedById: tenantUser.id });
  add({ reported: addDays(today, -3), unitId: demoLease.unitId, template: JOB_TEMPLATES[0], status: 'REQUESTED', requestedById: tenantUser.id });
  // Refurbishments on the units under maintenance.
  for (const [n, unit] of refurbUnits.slice(0, 3).entries()) {
    add({
      reported: addDays(today, -(20 + n * 12)),
      unitId: unit.id,
      template: REFURBISHMENT_TEMPLATES[n],
      status: 'IN_PROGRESS',
      assigneeId: technicians[n % technicians.length].id,
    });
  }
}

const VENDORS: Record<string, string> = {
  Salaries: 'Payroll (resident staff)',
  Security: 'Ceylon Guards (Pvt) Ltd',
  Cleaning: 'Spotless Cleaning Services',
  Utilities: 'CEB and National Water Supply Board',
  'Common Area Maintenance': 'Lanka Lift Services',
  Taxes: 'Colombo Municipal Council',
  Other: 'Sri Lanka Insurance Corporation',
};

/**
 * 12 months of operating expenses (handover 9.5): the monthly recurring series dated the 1st, the
 * quarterly rates on the 15th of Mar, Jun, Sep and Dec, and one annual insurance premium. Monthly
 * rows carry the recurring key, so the recurring-expenses job finds this month already posted.
 */
export async function seedExpenses(
  prisma: PrismaClient,
  opts: { today: string; accountantId: string; store: ObjectStore },
): Promise<number> {
  const { today, accountantId } = opts;
  const rng = new Rng(20261209);
  const categories = new Map((await prisma.expenseCategory.findMany()).map((c) => [c.name, c.id]));
  const currentMonth = monthOf(today);
  let count = 0;

  const add = async (category: string, date: string, rupees: number, description: string, recurring: boolean, receipt: boolean) => {
    const categoryId = categories.get(category);
    if (!categoryId) throw new Error(`Seed: missing expense category ${category}`);
    const vendor = VENDORS[category] ?? 'Vendor';
    const createdAt = colomboAt(date, '10:30:00');
    let receiptFileId: string | null = null;
    if (receipt) {
      const bytes = simplePdf(`Receipt: ${vendor}`, [description, `Date: ${date}`, `Amount: Rs. ${rupees.toLocaleString('en-US')}.00`]);
      const file = await prisma.file.create({ data: await storeFile(opts.store, `Receipt ${category} ${date}.pdf`, bytes, accountantId, createdAt) });
      receiptFileId = file.id;
    }
    await prisma.expense.create({
      data: {
        categoryId,
        amount: fromCents(rupees * 100),
        date: dbDate(date),
        vendor,
        description,
        recurring,
        receiptFileId,
        createdById: accountantId,
        recurringKey: recurring ? `${categoryId}|${vendor}|${monthOf(date)}` : null,
        createdAt,
      },
    });
    count++;
  };

  for (let back = 11; back >= 0; back--) {
    const month = addPeriods(currentMonth, -back);
    const first = `${month}-01`;
    await add('Salaries', first, back > 6 ? 385_000 : 410_000, `Resident staff salaries ${month}`, true, false);
    await add('Security', first, 210_000, `Security contract ${month}`, true, rng.chance(0.4));
    await add('Cleaning', first, 95_000, `Cleaning contract ${month}`, true, rng.chance(0.4));
    await add('Utilities', first, rng.int(152, 191) * 1000, `Common area electricity and water ${month}`, true, true);
    await add('Common Area Maintenance', first, 48_000 + rng.int(0, 12) * 1000, `Lift servicing and garden upkeep ${month}`, true, rng.chance(0.3));
    const rates = `${month}-15`;
    if ([3, 6, 9, 12].includes(Number(month.slice(5))) && rates <= today) {
      await add('Taxes', rates, 240_000, `Quarterly rates ${month}`, false, true);
    }
    if (back === 8) await add('Other', `${month}-10`, 480_000, 'Annual building insurance premium', false, true);
  }
  return count;
}
