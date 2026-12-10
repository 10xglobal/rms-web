/**
 * Units, tenants, leases and agreement files (handover sections 9.3 and 9.4).
 *
 * Leases are created ACTIVE at their opening rent. history.ts then replays 13 months through the
 * real billing engine (handover 9.4): invoices, payments, penalties, revisions and move-outs.
 */
import { Prisma, type PrismaClient, type UnitStatus, type UnitType } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { simplePdf } from '../../src/documents/simple-pdf';
import { DEMO_TENANTS } from './catalog';

export { simplePdf };

// ---------------------------------------------------------------------------
// Deterministic randomness, so every reseed gives the same demo
// ---------------------------------------------------------------------------

export class Rng {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0;
  }
  next(): number {
    // mulberry32
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
}

// ---------------------------------------------------------------------------
// Calendar helpers on "YYYY-MM-DD" strings (UTC based, no local time involved)
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);
const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (date: string, days: number) => fmt(utc(date) + days * DAY_MS);
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
const firstOfMonth = (date: string) => `${date.slice(0, 7)}-01`;
const db = (date: string) => new Date(utc(date));
const cents = (rupees: number) => new Prisma.Decimal(rupees.toFixed(2));

// ---------------------------------------------------------------------------
// Reference shapes
// ---------------------------------------------------------------------------

const POSITIONS: { type: UnitType; bedrooms: number; size: number; rent: number }[] = [
  { type: 'STUDIO', bedrooms: 1, size: 430, rent: 55_000 },
  { type: 'ONE_BED', bedrooms: 1, size: 620, rent: 85_000 },
  { type: 'TWO_BED', bedrooms: 2, size: 890, rent: 125_000 },
  { type: 'THREE_BED', bedrooms: 3, size: 1240, rent: 175_000 },
];

const MAINTENANCE_UNITS = ['A-502', 'B-104', 'B-504'];

const TENANT_DEFS: { name: string; passport?: boolean; female: boolean }[] = [
  { name: 'Dilani Wickramasinghe', female: true },
  { name: 'Nuwan Gunawardena', female: false },
  { name: 'Chamari Jayasekara', female: true },
  { name: 'Thilina Abeysinghe', female: false },
  { name: 'Sachini Dissanayake', female: true },
  { name: 'Lakmal Ranasinghe', female: false },
  { name: 'Ishara Madushani Perera', female: true },
  { name: 'Pradeep Kumara Herath', female: false },
  { name: 'Hasini Karunaratne', female: true },
  { name: 'Ruwan Pathirana', female: false },
  { name: 'Nilanthi Samarasinghe', female: true },
  { name: 'Dinesh Wijesekara', female: false },
  { name: 'Kumar Selvarajah', female: false },
  { name: 'Priya Nadarajah', female: true },
  { name: 'Arun Thiyagarajah', female: false },
  { name: 'Anjali Sivakumar', female: true },
  { name: 'Vimalan Rajendran', female: false },
  { name: 'Mohamed Fazil Hameed', female: false },
  { name: 'Fathima Rizna Cader', female: true },
  { name: 'Imran Mohideen', female: false },
  { name: 'Nusrath Jaleel', female: true },
  { name: 'Shanaka De Silva', female: false },
  { name: 'Roshani Fernando', female: true },
  { name: 'Damith Jayaratne', female: false },
  { name: 'Menaka Liyanage', female: true },
  { name: 'Gayan Bandara', female: false },
  { name: 'Tharushi Weerakoon', female: true },
  { name: 'Priyanka Sharma', passport: true, female: true },
  { name: 'Aiko Tanaka', passport: true, female: true },
  { name: 'Daniel Whitfield', passport: true, female: false },
  { name: 'Kavindi Amarasinghe', female: true },
  { name: 'Sahan Edirisinghe', female: false },
];

const MOBILE_PREFIXES = ['70', '71', '72', '74', '75', '76', '77', '78'];
const DOMAINS = ['gmail.com', 'gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com'];
const RELATIONSHIPS = ['Spouse', 'Mother', 'Father', 'Brother', 'Sister', 'Friend'];
const STREETS = [
  'Kotte Road, Rajagiriya',
  'Havelock Road, Colombo 05',
  'Galle Road, Dehiwala',
  'Duplication Road, Colombo 03',
  'High Level Road, Nugegoda',
  'Baseline Road, Colombo 09',
  'Negombo Road, Wattala',
  'Marine Drive, Mount Lavinia',
];
const CONTACT_FIRST = ['Sunil', 'Kamala', 'Ajith', 'Nirmala', 'Ravi', 'Shalini', 'Farook', 'Malathi'];

const phone = (rng: Rng) => `+94 ${rng.pick(MOBILE_PREFIXES)} ${rng.int(100, 999)} ${rng.int(1000, 9999)}`;

function nic(rng: Rng, female: boolean): string {
  const year = rng.int(1968, 2000);
  const day = String(rng.int(1, 365) + (female ? 500 : 0)).padStart(3, '0');
  if (rng.chance(0.6)) return `${String(year).slice(2)}${day}${rng.int(100, 999)}${rng.int(0, 9)}V`;
  return `${year}${day}${rng.int(1000, 9999)}${rng.int(0, 9)}`;
}

/** Unit for each tenant index that holds or held a lease, fixed where the demo depends on it. */
const FIXED_UNITS: Record<number, string> = { 0: 'B-404', 8: 'A-304', 22: 'A-103', 25: 'B-303', 29: 'A-501', 30: 'B-102' };

/** Writes bytes the same way FilesService does (local driver) and returns the File row data. */
export function storeFile(storageDir: string, name: string, bytes: Buffer, uploadedById: string, createdAt: Date, contentType = 'application/pdf') {
  const id = randomUUID();
  const storageKey = `seed/${id}`;
  const path = resolve(storageDir, storageKey);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
  return {
    id,
    name,
    contentType,
    sizeBytes: bytes.length,
    storageKey,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    uploadedById,
    createdAt,
  };
}

const formatRs = (rupees: number) =>
  `Rs. ${rupees.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ---------------------------------------------------------------------------

interface LeasePlan {
  index: number;
  unitNo: string;
  startDate: string;
  endDate: string;
  initialRent: number;
  monthlyRent: number;
  deposit: number;
  dueDay: number;
  status: 'ACTIVE' | 'MOVE_OUT' | 'CLOSED';
  moveOutDate: string | null;
  nextRevisionDate: string;
  rentIncreaseBps: number | null;
}

/** A lease as the history replay needs it. Leases are created ACTIVE at their opening rent. */
export interface SeededLease {
  id: string;
  index: number;
  startDate: string;
  /** State the replay must reach by today. */
  finalStatus: 'ACTIVE' | 'MOVE_OUT' | 'CLOSED';
  moveOutDate: string | null;
}

export interface PortfolioResult {
  demoTenantIds: [string, string];
  seededLeases: SeededLease[];
  units: number;
  tenants: number;
  leases: number;
  agreements: number;
}

/** Applies each anniversary that has passed, rounding half up to whole cents like the rules. */
function revise(initial: number, startDate: string, today: string, bps: number, stopAt?: string): { rent: number; next: string } {
  const limit = stopAt && stopAt < today ? stopAt : today;
  let rentCents = Math.round(initial * 100);
  let year = 1;
  while (addMonths(startDate, 12 * year) <= limit) {
    rentCents += Math.floor((rentCents * bps + 5000) / 10000);
    year++;
  }
  return { rent: rentCents / 100, next: addMonths(startDate, 12 * year) };
}

export async function seedPortfolio(
  prisma: PrismaClient,
  opts: { today: string; storageDir: string; managerId: string; defaultIncreaseBps: number },
): Promise<PortfolioResult> {
  const { today, storageDir, managerId, defaultIncreaseBps } = opts;
  const rng = new Rng(20261202);
  const property = await prisma.property.findFirstOrThrow();

  // Units -------------------------------------------------------------------
  const units = new Map<string, { id: string; baseRent: number; position: number; floor: number }>();
  for (const block of ['A', 'B']) {
    for (let floor = 1; floor <= 5; floor++) {
      for (let position = 1; position <= 4; position++) {
        const spec = POSITIONS[position - 1];
        const unitNo = `${block}-${floor}0${position}`;
        const baseRent = spec.rent + (floor - 1) * 2_500;
        const row = await prisma.unit.create({
          data: {
            propertyId: property.id,
            unitNo,
            type: spec.type,
            floor,
            sizeSqft: spec.size + rng.int(-20, 40),
            bedrooms: spec.bedrooms,
            status: 'VACANT',
            baseRent: cents(baseRent),
            createdAt: db(addDays(today, -760)),
          },
        });
        units.set(unitNo, { id: row.id, baseRent, position, floor });
      }
    }
  }

  // Which unit each leasing tenant gets ---------------------------------------
  const taken = new Set([...Object.values(FIXED_UNITS), ...MAINTENANCE_UNITS]);
  const free = [...units.keys()].filter((u) => !taken.has(u));
  const unitFor = (index: number): string => {
    const fixed = FIXED_UNITS[index];
    if (fixed) return fixed;
    const pick = free.splice(rng.int(0, free.length - 1), 1)[0];
    return pick;
  };

  // Lease plans ---------------------------------------------------------------
  const plans: LeasePlan[] = [];
  const thisMonth = firstOfMonth(today);
  for (let index = 0; index <= 30; index++) {
    const unitNo = unitFor(index);
    const unit = units.get(unitNo)!;
    const bps = index === 5 ? 800 : defaultIncreaseBps;
    let plan: LeasePlan;

    if (index === 0) {
      // Demo tenant 1: 24 month lease from the 1st, 14 months ago, revised once (187,000 to 205,700).
      const start = addMonths(thisMonth, -14);
      plan = {
        index, unitNo, startDate: start, endDate: addDays(addMonths(start, 24), -1),
        initialRent: 187_000, monthlyRent: 205_700, deposit: 374_000, dueDay: 1,
        status: 'ACTIVE', moveOutDate: null, nextRevisionDate: addMonths(start, 24), rentIncreaseBps: null,
      };
    } else if (index === 8) {
      // Demo tenant 2: moving out in 5 days, owes rent (the billing slice adds the arrears).
      const start = addDays(addMonths(today, -5), 4);
      plan = {
        index, unitNo, startDate: start, endDate: addDays(addMonths(start, 12), -1),
        initialRent: 186_000, monthlyRent: 186_000, deposit: 558_000, dueDay: 7,
        status: 'MOVE_OUT', moveOutDate: addDays(today, 5), nextRevisionDate: addMonths(start, 12), rentIncreaseBps: null,
      };
    } else {
      const term = rng.chance(0.5) ? 24 : 12;
      const rentBase = unit.baseRent * (1 + (rng.next() * 0.1 - 0.05));
      const initialRent = Math.round(rentBase / 500) * 500;
      const deposit = initialRent * rng.pick([2, 3, 3, 3, 4]);
      const dueDay = rng.pick([1, 5, 7, 10, 15]);
      let endDate: string;
      if (index === 7) {
        // First anniversary 10 days away, so the Rent revisions screen has an upcoming one.
        const start = addMonths(addDays(today, 10), -12);
        endDate = addDays(addMonths(start, 24), -1);
      } else if (index === 29 || index === 30) {
        endDate = addDays(today, -rng.int(40, 150));
      } else if (index === 22) {
        endDate = addDays(today, rng.int(60, 200));
      } else {
        const maxAhead = term === 24 ? 640 : 330;
        endDate = addDays(today, rng.int(8, maxAhead));
      }
      const startDate = index === 7 ? addMonths(addDays(today, 10), -12) : addDays(addMonths(endDate, -term), 1);
      const closed = index === 29 || index === 30;
      const moveOut = closed ? addDays(endDate, -rng.int(0, 20)) : index === 22 ? addDays(today, -14) : index === 25 ? addDays(today, 10) : null;
      const revised = revise(initialRent, startDate, today, bps, closed ? moveOut ?? undefined : undefined);
      plan = {
        index, unitNo, startDate, endDate, initialRent, monthlyRent: revised.rent, deposit, dueDay,
        status: closed ? 'CLOSED' : index === 22 || index === 25 ? 'MOVE_OUT' : 'ACTIVE',
        moveOutDate: moveOut, nextRevisionDate: revised.next, rentIncreaseBps: index === 5 ? 800 : null,
      };
    }
    plans.push(plan);
  }

  // Tenants -------------------------------------------------------------------
  const tenantIds: string[] = [];
  for (const [index, def] of TENANT_DEFS.entries()) {
    const plan = plans[index];
    const status = index >= 29 && index <= 30 ? 'FORMER' : index === 31 ? 'PROSPECT' : 'ACTIVE';
    const createdAt = db(plan ? addDays(plan.startDate, -rng.int(7, 30)) : addDays(today, -12));
    const demo = index === 0 ? DEMO_TENANTS[0] : index === 8 ? DEMO_TENANTS[1] : null;
    let data: Prisma.TenantCreateInput;
    if (demo) {
      // The login email belongs to the User row created after this.
      const { login, ...profile } = demo;
      void login;
      data = { ...profile, status, createdAt };
    } else {
      const parts = def.name.split(' ');
      const own = phone(rng);
      const last = parts[parts.length - 1];
      data = {
        fullName: def.name,
        idType: def.passport ? 'PASSPORT' : 'NIC',
        idNumber: def.passport ? `${rng.pick(['N', 'P', 'TK', 'GB'])}${rng.int(1_000_000, 9_999_999)}` : nic(rng, def.female),
        phone: own,
        email: `${parts[0].toLowerCase()}.${last.toLowerCase()}@${rng.pick(DOMAINS)}`,
        whatsapp: rng.chance(0.75) ? own : null,
        address: def.passport ? null : `${rng.int(3, 180)}/${rng.int(1, 12)}, ${rng.pick(STREETS)}`,
        emergencyName: `${rng.pick(CONTACT_FIRST)} ${last}`,
        emergencyPhone: phone(rng),
        emergencyRelationship: rng.pick(RELATIONSHIPS),
        status,
        createdAt,
      };
    }
    const row = await prisma.tenant.create({ data });
    tenantIds.push(row.id);
  }

  // Leases, unit statuses and agreements -----------------------------------
  let agreements = 0;
  const seededLeases: SeededLease[] = [];
  for (const plan of plans) {
    const unit = units.get(plan.unitNo)!;
    const createdAt = db(addDays(plan.startDate, -3));
    const lease = await prisma.lease.create({
      data: {
        unitId: unit.id,
        tenantId: tenantIds[plan.index],
        startDate: db(plan.startDate),
        endDate: db(plan.endDate),
        // Opening state: the history replay applies the revisions and the move-outs day by day.
        monthlyRent: cents(plan.initialRent),
        initialRent: cents(plan.initialRent),
        deposit: cents(plan.deposit),
        dueDay: plan.dueDay,
        status: 'ACTIVE',
        nextRevisionDate: db(addMonths(plan.startDate, 12)),
        rentIncreaseBps: plan.rentIncreaseBps,
        moveOutDate: null,
        createdAt,
      },
    });
    seededLeases.push({ id: lease.id, index: plan.index, startDate: plan.startDate, finalStatus: plan.status, moveOutDate: plan.moveOutDate });
    const tenantName = TENANT_DEFS[plan.index].name;
    const versions = utc(today) - utc(plan.startDate) > 365 * DAY_MS ? 2 : 1;
    for (let version = 1; version <= versions; version++) {
      const uploadedAt = version === 1 ? createdAt : db(addMonths(plan.startDate, 12));
      const title = version === 1 ? 'Lease agreement' : 'Lease addendum: annual rent revision';
      const bytes = simplePdf(title, [
        `Lakeview Residencies, unit ${plan.unitNo}`,
        `Tenant: ${tenantName}`,
        `Term: ${plan.startDate} to ${plan.endDate}`,
        `Monthly rent: ${formatRs(version === 1 ? plan.initialRent : plan.monthlyRent)}`,
        `Security deposit: ${formatRs(plan.deposit)}`,
        `Rent due on day ${plan.dueDay} of each month.`,
        'Demo document created by the seed script.',
      ]);
      const name = `lease-${plan.unitNo}-v${version}.pdf`;
      const file = await prisma.file.create({ data: storeFile(storageDir, name, bytes, managerId, uploadedAt) });
      await prisma.agreementDocument.create({
        data: {
          leaseId: lease.id,
          version,
          fileId: file.id,
          notes: version === 1 ? 'Signed copy' : 'Addendum for the annual rent revision',
          uploadedById: managerId,
          uploadedAt,
        },
      });
      agreements++;
    }
  }

  const statusOf = (unitNo: string): UnitStatus => {
    if (MAINTENANCE_UNITS.includes(unitNo)) return 'MAINTENANCE';
    const plan = plans.find((p) => p.unitNo === unitNo && p.status !== 'CLOSED');
    if (!plan) return 'VACANT';
    return plan.status === 'MOVE_OUT' ? 'MOVING_OUT' : 'OCCUPIED';
  };
  for (const [unitNo, unit] of units) {
    const status = statusOf(unitNo);
    if (status !== 'VACANT') await prisma.unit.update({ where: { id: unit.id }, data: { status } });
  }

  return {
    demoTenantIds: [tenantIds[0], tenantIds[8]],
    seededLeases,
    units: units.size,
    tenants: tenantIds.length,
    leases: plans.length,
    agreements,
  };
}
