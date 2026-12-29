/**
 * Builds the mock database. Instead of writing static fixtures, it replays 12 months of
 * operations (invoice runs, rent revisions, daily penalties, payments, maintenance,
 * move-outs) through the same engine the API handlers use, so every balance, penalty and
 * settlement in the data obeys the business rules.
 */
import type {
  Id,
  InspectionLine,
  IsoDate,
  Lease,
  MaintenancePriority,
  MaintenanceStatus,
  PaymentMethod,
  Unit,
  UnitType,
  User,
} from "@/lib/api/types";
import { formatMoney } from "@/lib/utils/money";
import { addAudit, createEmptyDb, nextId, notify, type Db } from "../domain/db";
import {
  accruePenalties,
  activeLeaseForUnit,
  addCostLine,
  applyRentRevisions,
  approveSettlement,
  calculateSettlement,
  completeInspection,
  completeJob,
  completeSettlement,
  createInspection,
  createMaintenanceJob,
  generateInvoices,
  mustFind,
  outstandingCharges,
  recordPayment,
  registerFile,
  sendExpiryAlerts,
  sendReminders,
  signInspection,
  signSettlement,
  startMoveOut,
  updateInspectionLine,
  waivePenalty,
} from "../domain/engine";
import { refresh } from "../domain/analytics";
import {
  addDays,
  addMonths,
  addPeriods,
  dayOfMonth,
  isoAt,
  monthOf,
  todayColombo,
} from "../util/dates";
import { createRng, type Rng } from "../util/rng";
import { EXPENSE_CATEGORY_DEFS, STAFF, seedRoles, seedTemplates } from "./catalog";
import { inventoryFor } from "./inventory";
import { photoDataUrl, signatureDataUrl } from "./media";
import { buildTenant, TENANT_DEFS } from "./people";

const SEED = 20_261_202;

const UNIT_PLAN: { type: UnitType; bedrooms: number; sizeSqft: number; rentRupees: number }[] = [
  { type: "STUDIO", bedrooms: 1, sizeSqft: 430, rentRupees: 55_000 },
  { type: "ONE_BED", bedrooms: 1, sizeSqft: 620, rentRupees: 85_000 },
  { type: "TWO_BED", bedrooms: 2, sizeSqft: 890, rentRupees: 125_000 },
  { type: "THREE_BED", bedrooms: 3, sizeSqft: 1240, rentRupees: 175_000 },
];

type ProfileKind = "PUNCTUAL" | "LATE" | "PARTIAL" | "DELINQUENT";
interface Profile {
  kind: ProfileKind;
  /** Rent periods from this one on are never paid (DELINQUENT only). */
  unpaidFromPeriod?: string;
  method: PaymentMethod;
}

interface JobTemplate {
  title: string;
  description: string;
  priority: MaintenancePriority;
  labour: [string, number, number];
  material: [string, number, number];
}

const JOB_TEMPLATES: JobTemplate[] = [
  {
    title: "Leaking kitchen tap",
    description: "Water dripping under the kitchen sink mixer.",
    priority: "MEDIUM",
    labour: ["Plumber labour", 1, 3500],
    material: ["Mixer tap cartridge", 1, 4800],
  },
  {
    title: "Air conditioner not cooling",
    description: "Split AC runs but the room does not cool.",
    priority: "HIGH",
    labour: ["AC technician visit", 1, 6000],
    material: ["Refrigerant gas top up", 1, 9500],
  },
  {
    title: "Water heater replacement",
    description: "Geyser tripped and will not heat.",
    priority: "MEDIUM",
    labour: ["Installation", 1, 5000],
    material: ["Instant water heater 3.5kW", 1, 38000],
  },
  {
    title: "Blocked bathroom drain",
    description: "Water drains slowly in the shower area.",
    priority: "LOW",
    labour: ["Plumber labour", 1, 4000],
    material: ["Drain cleaning chemicals", 1, 1200],
  },
  {
    title: "Electrical short circuit in bedroom",
    description: "Sockets in the main bedroom trip the breaker.",
    priority: "URGENT",
    labour: ["Electrician labour", 2, 4500],
    material: ["MCB and wiring", 1, 7800],
  },
  {
    title: "Door lock replacement",
    description: "Main door lock is jammed.",
    priority: "MEDIUM",
    labour: ["Locksmith", 1, 3000],
    material: ["Mortise lock set", 1, 8500],
  },
  {
    title: "Repaint after water seepage",
    description: "Ceiling patch and wall stains after seepage.",
    priority: "LOW",
    labour: ["Painter labour", 3, 6000],
    material: ["Emulsion paint 4L", 3, 7200],
  },
  {
    title: "Ceiling fan not working",
    description: "Living room fan hums but does not turn.",
    priority: "LOW",
    labour: ["Electrician", 1, 2500],
    material: ["Fan capacitor", 1, 1400],
  },
  {
    title: "Intercom fault",
    description: "Door intercom has no audio.",
    priority: "LOW",
    labour: ["Technician", 1, 3500],
    material: ["Intercom handset", 1, 6800],
  },
  {
    title: "Gas cooker regulator leak",
    description: "Smell of gas near the regulator.",
    priority: "HIGH",
    labour: ["Technician", 1, 2500],
    material: ["Gas regulator", 1, 4200],
  },
];

const CHARGEABLE_TEMPLATES: JobTemplate[] = [
  {
    title: "Broken bathroom mirror (tenant damage)",
    description: "Mirror cracked, reported by tenant.",
    priority: "LOW",
    labour: ["Glass fitter", 1, 3000],
    material: ["Mirror 24x36 inch", 1, 11500],
  },
  {
    title: "Damaged wardrobe door (tenant damage)",
    description: "Hinge torn out of the wardrobe door.",
    priority: "LOW",
    labour: ["Carpenter", 1, 4500],
    material: ["Hinges and panel repair", 1, 9800],
  },
  {
    title: "Drain blocked by misuse (tenant)",
    description: "Kitchen drain blocked with grease and waste.",
    priority: "LOW",
    labour: ["Plumber labour", 1, 4500],
    material: ["Jetting and cleaning", 1, 6000],
  },
  {
    title: "Cracked cooker glass top (tenant damage)",
    description: "Glass top cracked by impact.",
    priority: "MEDIUM",
    labour: ["Technician", 1, 2500],
    material: ["Glass hob top", 1, 21500],
  },
];

const MAINTENANCE_UNIT_JOBS: JobTemplate[] = [
  {
    title: "Bathroom refurbishment",
    description: "Retile, new fittings and waterproofing before re-letting.",
    priority: "MEDIUM",
    labour: ["Tiler and plumber", 6, 6500],
    material: ["Tiles, sanitaryware and fittings", 1, 142000],
  },
  {
    title: "Water seepage repair and repaint",
    description: "Fix the seepage source then repaint two rooms.",
    priority: "HIGH",
    labour: ["Waterproofing and painting crew", 8, 6000],
    material: ["Waterproofing compound and paint", 1, 56000],
  },
  {
    title: "Rewiring and AC replacement",
    description: "Replace old wiring and install a new split AC.",
    priority: "HIGH",
    labour: ["Electrician and AC installer", 5, 7000],
    material: ["Wiring, breaker box and AC unit", 1, 205000],
  },
];

const VENDORS: Record<string, string> = {
  Salaries: "Payroll (resident staff)",
  Security: "Ceylon Guards (Pvt) Ltd",
  Cleaning: "Spotless Cleaning Services",
  Utilities: "CEB and National Water Supply Board",
  "Common Area Maintenance": "Lanka Lift Services",
  Taxes: "Colombo Municipal Council",
  Other: "Sri Lanka Insurance Corporation",
};

export function buildSeed(today: IsoDate = todayColombo()): Db {
  const rng = createRng(SEED);
  const db = createEmptyDb(today);
  db.notifyFrom = addDays(today, -75);
  const currentMonth = monthOf(today);
  const simStart = `${addPeriods(currentMonth, -12)}-${String(db.settings.billingDay).padStart(2, "0")}`;

  // ---- Reference data --------------------------------------------------------------
  seedRoles(db);
  seedTemplates(db, addMonths(today, -18));
  for (const def of EXPENSE_CATEGORY_DEFS)
    db.expenseCategories.push({ id: nextId(db, "cat"), ...def });

  for (const s of STAFF) {
    db.users.push({
      id: nextId(db, "usr"),
      ...s,
      status: "ACTIVE",
      tenantId: null,
      lastLoginAt: isoAt(
        addDays(today, -rng.int(0, 4)),
        `0${rng.int(7, 9)}:${String(rng.int(10, 59))}:00`,
      ),
      createdAt: isoAt(addMonths(today, -18), "09:00:00"),
    });
  }
  const admin = db.users.find((u) => u.role === "SUPER_ADMIN") as User;
  const manager = db.users.find((u) => u.role === "MANAGER") as User;
  const accountant = db.users.find((u) => u.role === "ACCOUNTANT") as User;
  const maintenanceStaff = db.users.filter((u) => u.role === "MAINTENANCE");

  db.properties.push({
    id: nextId(db, "prp"),
    name: "Lakeview Residencies",
    address: "48/2 Kotte Road, Rajagiriya",
    city: "Sri Jayawardenepura Kotte",
    district: "Colombo",
    contactPhone: "+94 11 288 0044",
    contactEmail: "office@lakeview-residencies.lk",
    bank: {
      bankName: "Commercial Bank of Ceylon",
      accountName: "Lakeview Residencies (Pvt) Ltd",
      accountNumber: "8001234567",
      branch: "Colombo 07",
    },
    logo: null,
    totalUnits: 40,
  });
  const property = db.properties[0];

  // ---- Units and inventory ---------------------------------------------------------
  for (const block of ["A", "B"]) {
    for (let floor = 1; floor <= 5; floor++) {
      for (let pos = 0; pos < 4; pos++) {
        const plan = UNIT_PLAN[pos];
        db.units.push({
          id: nextId(db, "unt"),
          propertyId: property.id,
          unitNo: `${block}-${floor}0${pos + 1}`,
          type: plan.type,
          floor,
          sizeSqft: plan.sizeSqft + rng.int(-20, 40),
          bedrooms: plan.bedrooms,
          status: "VACANT",
          baseRentCents: (plan.rentRupees + (floor - 1) * 2500) * 100,
          currentLeaseId: null,
          currentTenantName: null,
        });
      }
    }
  }
  for (const unit of db.units) {
    for (const item of inventoryFor(unit, rng)) {
      db.inventory.push({ id: nextId(db, "itm"), unitNo: unit.unitNo, photos: [], ...item });
    }
  }

  // ---- Tenants and unit allocation ----------------------------------------------------
  const tenants = TENANT_DEFS.map((def, i) => {
    const tenant = {
      ...buildTenant(
        def,
        i,
        nextId(db, "ten"),
        isoAt(addMonths(today, -rng.int(2, 26)), "10:00:00"),
        rng,
      ),
      currentUnitNo: null,
    };
    db.tenants.push(tenant);
    return tenant;
  });
  tenants[31].status = "PROSPECT";
  db.users.push({
    id: nextId(db, "usr"),
    name: tenants[0].fullName,
    email: "tenant@rms.lk",
    phone: tenants[0].phone,
    role: "TENANT",
    status: "ACTIVE",
    tenantId: tenants[0].id,
    lastLoginAt: isoAt(addDays(today, -1), "19:20:00"),
    createdAt: isoAt(addMonths(today, -14), "09:00:00"),
  });

  /** Tenant and lease index of the second demo tenant, who is overdue (a DELINQUENT profile). */
  const DUE_DEMO = 8;
  // A second demo tenant (tenant2@rms.lk) who is behind on rent and has a settlement to sign.
  db.users.push({
    id: nextId(db, "usr"),
    name: tenants[DUE_DEMO].fullName,
    email: "tenant2@rms.lk",
    phone: tenants[DUE_DEMO].phone,
    role: "TENANT",
    status: "ACTIVE",
    tenantId: tenants[DUE_DEMO].id,
    lastLoginAt: isoAt(addDays(today, -3), "08:40:00"),
    createdAt: isoAt(addMonths(today, -10), "09:00:00"),
  });

  const shuffledUnits = rng.shuffle(db.units);
  const unitFor = (tenantIndex: number): Unit => shuffledUnits[tenantIndex]; // 0..28 current, 29,30 former
  for (const [i] of tenants.entries()) if (i <= 30) unitFor(i).status = "OCCUPIED";
  for (const unit of shuffledUnits.slice(31, 34)) unit.status = "MAINTENANCE";

  // ---- Leases -------------------------------------------------------------------------
  const M1 = 22;
  const M2 = 25;
  const F1 = 29;
  const F2 = 30;
  /** Index of the lease with an anniversary coming up (see the lease loop). */
  const REVISION_DEMO = 7;
  const profiles = new Map<Id, Profile>();
  const profileKindFor: Record<number, ProfileKind> = {};
  for (const i of [8, 13, 19]) profileKindFor[i] = "DELINQUENT";
  for (const i of [4, 11, 17]) profileKindFor[i] = "PARTIAL";
  for (const i of [2, 6, 9, 14, 20, 24, 26]) profileKindFor[i] = "LATE";

  const offsets = [8, 15, 22, 28, 34, 41, 47, 53, 58, 64, 70, 77, 83, 89];
  while (offsets.length < 26) offsets.push(rng.int(95, 640));
  const shuffledOffsets = rng.shuffle(offsets);
  let offsetIndex = 0;

  const moveOutDates: Record<number, IsoDate> = {
    [F1]: addDays(today, -95),
    [F2]: addDays(today, -60),
    [M1]: addDays(today, -14),
    [M2]: addDays(today, 6),
  };

  const leaseOf = new Map<number, Lease>();
  for (let i = 0; i <= 30; i++) {
    const unit = unitFor(i);
    const tenant = tenants[i];
    let startDate: IsoDate;
    let endDate: IsoDate;
    const moveOutDate = moveOutDates[i] ?? null;

    if (i === 0) {
      startDate = `${monthOf(addMonths(today, -14))}-01`;
      endDate = addDays(addMonths(startDate, 24), -1);
    } else if (i === F1) {
      endDate = moveOutDate as IsoDate;
      startDate = addDays(addMonths(endDate, -24), 1);
    } else if (i === F2) {
      startDate = addDays(addMonths(moveOutDate as IsoDate, -9), 0);
      endDate = addDays(addMonths(startDate, 12), -1);
    } else if (i === M1 || i === M2) {
      endDate = moveOutDate as IsoDate;
      startDate = addDays(addMonths(endDate, rng.pick([-12, -24])), 1);
    } else {
      const offset = shuffledOffsets[offsetIndex++];
      endDate = addDays(today, offset);
      const term = offset > 355 ? 24 : rng.pick([12, 24]);
      startDate = addDays(addMonths(endDate, -term), 1);
      // One ordinary lease is a 24 month term whose first anniversary lands in 10 days, so the
      // rent revision screens always have an upcoming revision to show. Set after the random
      // draws above so the rest of the seed is unchanged.
      if (i === REVISION_DEMO) {
        startDate = addDays(addMonths(today, -12), 10);
        endDate = addDays(addMonths(startDate, 24), -1);
      }
    }

    const rentCents =
      Math.round((unit.baseRentCents * (0.95 + rng.next() * 0.1)) / 50_000) * 50_000;
    const lease: Lease = {
      id: nextId(db, "lse"),
      unitId: unit.id,
      unitNo: unit.unitNo,
      tenantId: tenant.id,
      tenantName: tenant.fullName,
      startDate,
      endDate,
      monthlyRentCents: rentCents,
      initialRentCents: rentCents,
      depositCents: rentCents * rng.pick([2, 3, 3, 3, 4]),
      dueDay: rng.pick([1, 5, 5, 7, 10, 10, 15]),
      status: "ACTIVE",
      nextRevisionDate: addMonths(startDate, 12),
      rentIncreaseBps: i === 5 ? 800 : null,
      moveOutDate,
      daysToExpiry: 0,
      hasAgreement: false,
      createdAt: isoAt(addDays(startDate, -10), "11:00:00"),
    };
    db.leases.push(lease);
    leaseOf.set(i, lease);

    const kind: ProfileKind =
      i === F2 || i === M1 ? "DELINQUENT" : (profileKindFor[i] ?? "PUNCTUAL");
    const unpaidFromPeriod =
      i === F2
        ? addPeriods(monthOf(moveOutDate as IsoDate), -2)
        : i === M1
          ? monthOf(moveOutDate as IsoDate)
          : i === 8
            ? addPeriods(currentMonth, -2)
            : addPeriods(currentMonth, -1);
    profiles.set(lease.id, {
      kind,
      unpaidFromPeriod: kind === "DELINQUENT" ? unpaidFromPeriod : undefined,
      method: rng.pick<PaymentMethod>([
        "BANK_TRANSFER",
        "BANK_TRANSFER",
        "BANK_TRANSFER",
        "CASH",
        "CHEQUE",
        "CARD",
      ]),
    });

    // Agreement document, with an addendum when the lease has been running over a year.
    const versions = diffMonths(startDate, today) > 12 ? 2 : 1;
    for (let v = 1; v <= versions; v++) {
      db.agreements.push({
        id: nextId(db, "agr"),
        leaseId: lease.id,
        version: v,
        file: registerFile(db, {
          name: `Lease Agreement ${unit.unitNo} v${v}.pdf`,
          contentType: "application/pdf",
          sizeBytes: 180_000 + v * 42_000,
        }),
        notes: v === 1 ? "Signed original" : "Addendum for annual rent revision",
        uploadedById: manager.id,
        uploadedByName: manager.name,
        uploadedAt: isoAt(v === 1 ? addDays(startDate, -3) : addMonths(startDate, 12), "14:00:00"),
      });
    }
  }

  // Revisions for anniversaries before the simulated window.
  applyRentRevisions(db, addDays(simStart, -1));

  // ---- Move-in inspections (all before the window, the data is historic) ----------------
  const moveInLeases = [M1, M2, F1, F2, 0, 1, 3, 7, 10, 12, 15, 18].map(
    (i) => leaseOf.get(i) as Lease,
  );
  const demoTenantLease = leaseOf.get(0) as Lease;
  for (const lease of moveInLeases) {
    const { inspection, lines } = createInspection(
      db,
      {
        leaseId: lease.id,
        type: "MOVE_IN",
        date: lease.startDate,
        inspectorId: manager.id,
        notes: "Unit handed over clean, keys issued.",
      },
      lease.startDate,
    );
    // Condition at move in is what the inventory recorded then. Photograph a few items.
    for (const line of lines.slice(0, 3)) {
      line.photos.push(
        registerFile(db, {
          name: `${line.itemName} move-in.png`,
          contentType: "image/svg+xml",
          sizeBytes: 9000,
          url: photoDataUrl(`${line.itemName} (move-in)`),
        }),
      );
    }
    completeInspection(db, inspection);
    const at = isoAt(lease.startDate, "15:00:00");
    // The demo tenant (tenant@rms.lk) has not signed their move-in yet: it waits on their signature.
    if (lease !== demoTenantLease) {
      signInspection(db, inspection, {
        signerType: "TENANT",
        signerName: lease.tenantName,
        imageDataUrl: signatureDataUrl(lease.tenantName),
        at,
        ip: "10.0.4.50",
      });
    }
    signInspection(db, inspection, {
      signerType: "MANAGER",
      signerName: manager.name,
      imageDataUrl: signatureDataUrl(manager.name),
      at,
      ip: "10.0.4.21",
    });
  }

  // ---- Scheduled events ---------------------------------------------------------------
  const events = new Map<IsoDate, (() => void)[]>();
  const at = (date: IsoDate, fn: () => void) => {
    if (date < simStart || date > today) return;
    const list = events.get(date) ?? [];
    list.push(fn);
    events.set(date, list);
  };

  const signBoth = (kind: "inspection" | "settlement", id: Id, lease: Lease, date: IsoDate) => {
    const stamp = isoAt(date, "15:30:00");
    const payload = (name: string, signerType: "TENANT" | "MANAGER") => ({
      signerType,
      signerName: name,
      imageDataUrl: signatureDataUrl(name),
      at: stamp,
      ip: signerType === "TENANT" ? "10.0.4.50" : "10.0.4.21",
    });
    if (kind === "inspection") {
      const inspection = mustFind(db.inspections, id, "Inspection");
      signInspection(db, inspection, payload(lease.tenantName, "TENANT"));
      signInspection(db, inspection, payload(manager.name, "MANAGER"));
    } else {
      const settlement = mustFind(db.settlements, id, "Settlement");
      signSettlement(db, settlement, payload(lease.tenantName, "TENANT"));
      signSettlement(db, settlement, payload(manager.name, "MANAGER"));
    }
  };

  const damageLine = (
    inspectionId: Id,
    name: string,
    patch: Parameters<typeof updateInspectionLine>[3],
    caption: string,
  ) => {
    const inspection = mustFind(db.inspections, inspectionId, "Inspection");
    const line = db.inspectionLines.find(
      (l: InspectionLine) => l.inspectionId === inspectionId && l.itemName.startsWith(name),
    );
    if (!line) return;
    updateInspectionLine(db, inspection, line, patch);
    if (caption) {
      line.photos.push(
        registerFile(db, {
          name: `${name} damage.png`,
          contentType: "image/svg+xml",
          sizeBytes: 9500,
          url: photoDataUrl(caption),
        }),
      );
    }
  };

  interface MoveOutPlan {
    index: number;
    damage: { item: string; patch: Parameters<typeof updateInspectionLine>[3]; caption: string }[];
    /** Offsets in days after move out. `null` stops the flow at that stage. */
    calculate: number;
    approve: number | null;
    complete: number | null;
  }
  const plans: MoveOutPlan[] = [
    {
      index: F1,
      damage: [
        { item: "Wardrobe", patch: { condition: "DAMAGED" }, caption: "Wardrobe door off hinge" },
        { item: "Curtain rods", patch: { quantityFound: 3 }, caption: "Missing curtain rod" },
      ],
      calculate: 3,
      approve: 6,
      complete: 9,
    },
    {
      index: F2,
      damage: [
        {
          item: "Refrigerator",
          patch: { condition: "DAMAGED" },
          caption: "Refrigerator door seal torn",
        },
        { item: "Main door key", patch: { quantityFound: 1 }, caption: "" },
      ],
      calculate: 3,
      approve: 7,
      complete: 12,
    },
    {
      index: M1,
      damage: [
        {
          item: "Air conditioner",
          patch: { condition: "DAMAGED" },
          caption: "AC indoor unit cracked",
        },
      ],
      calculate: 3,
      approve: 11,
      complete: null,
    },
  ];
  for (const plan of plans) {
    const lease = leaseOf.get(plan.index) as Lease;
    const moveOut = moveOutDates[plan.index];
    at(moveOut, () => {
      startMoveOut(db, lease, moveOut);
      const { inspection } = createInspection(
        db,
        {
          leaseId: lease.id,
          type: "MOVE_OUT",
          date: moveOut,
          inspectorId: manager.id,
          notes: "Move-out inspection with tenant present.",
        },
        moveOut,
      );
      for (const d of plan.damage) damageLine(inspection.id, d.item, d.patch, d.caption);
      completeInspection(db, inspection);
      signBoth("inspection", inspection.id, lease, moveOut);
    });
    at(addDays(moveOut, plan.calculate), () => {
      const settlement = calculateSettlement(
        db,
        lease.id,
        isoAt(addDays(moveOut, plan.calculate), "11:00:00"),
      );
      signBoth("settlement", settlement.id, lease, addDays(moveOut, plan.calculate));
    });
    if (plan.approve !== null) {
      at(addDays(moveOut, plan.approve), () => {
        const settlement = db.settlements.find((s) => s.leaseId === lease.id);
        if (settlement)
          approveSettlement(
            db,
            settlement,
            manager,
            isoAt(addDays(moveOut, plan.approve as number), "14:00:00"),
          );
      });
    }
    if (plan.complete !== null) {
      at(addDays(moveOut, plan.complete), () => {
        const settlement = db.settlements.find((s) => s.leaseId === lease.id);
        if (settlement)
          completeSettlement(
            db,
            settlement,
            accountant,
            isoAt(addDays(moveOut, plan.complete as number), "16:00:00"),
          );
      });
    }
  }

  // M2 has given notice and the move-out inspection is under way.
  const m2 = leaseOf.get(M2) as Lease;
  at(addDays(today, -2), () => startMoveOut(db, m2, moveOutDates[M2]));
  at(addDays(today, -1), () => {
    const { inspection } = createInspection(
      db,
      {
        leaseId: m2.id,
        type: "MOVE_OUT",
        date: addDays(today, -1),
        inspectorId: maintenanceStaff[0].id,
        notes: "Walkthrough started, bedrooms done.",
      },
      addDays(today, -1),
    );
    damageLine(
      inspection.id,
      "Bed with mattress",
      { condition: "FAIR", remarks: "Mattress sagging" },
      "",
    );
    damageLine(inspection.id, "Wardrobe", { condition: "FAIR" }, "");
  });

  // Maintenance jobs ---------------------------------------------------------------
  const currentIdx = Array.from({ length: 29 }, (_, i) => i);
  const jobUnitFor = (i: number) => unitFor(i).id;
  const addJob = (opts: {
    reported: IsoDate;
    unitId: Id;
    template: JobTemplate;
    status: MaintenanceStatus;
    chargeable?: boolean;
    daysToComplete?: number;
    assignee?: User;
    requestedBy?: User;
  }) => {
    const { reported, unitId, template, status } = opts;
    at(reported, () => {
      const job = createMaintenanceJob(
        db,
        {
          unitId,
          title: template.title,
          description: template.description,
          priority: template.priority,
          chargeableToTenant: opts.chargeable ?? false,
          assignedToId: opts.assignee?.id ?? null,
        },
        opts.requestedBy?.id ?? manager.id,
        isoAt(reported, "11:15:00"),
      );
      const lease = activeLeaseForUnit(db, unitId);
      if (job.leaseId && lease && lease.startDate > reported) {
        job.leaseId = null;
        job.tenantName = null;
        job.chargeableToTenant = false;
      }
      const lines: [string, number, number][] = [template.labour, template.material];
      if (status === "COMPLETED" || status === "IN_PROGRESS") {
        addCostLine(db, job, {
          type: "LABOUR",
          description: lines[0][0],
          quantity: lines[0][1],
          unitCostCents: lines[0][2] * 100,
        });
        if (status === "COMPLETED") {
          addCostLine(db, job, {
            type: "MATERIAL",
            description: lines[1][0],
            quantity: lines[1][1],
            unitCostCents: lines[1][2] * 100,
          });
        }
      }
      if (status === "IN_PROGRESS") job.status = "IN_PROGRESS";
      if (status === "CANCELLED") job.status = "CANCELLED";
      if (status === "REQUESTED") {
        job.status = "REQUESTED";
        job.assignedToId = null;
        job.assignedToName = null;
      }
      if (status === "COMPLETED") {
        const doneOn = addDays(reported, opts.daysToComplete ?? rng.int(1, 9));
        if (!job.assignedToId) {
          const worker = rng.pick(maintenanceStaff);
          job.assignedToId = worker.id;
          job.assignedToName = worker.name;
        }
        const completeAt = doneOn > today ? today : doneOn;
        // Completion is an event of its own so its invoice lands in the ledger on that day.
        at(completeAt, () => {
          if (job.status === "COMPLETED") return;
          completeJob(db, job, isoAt(completeAt, "16:45:00"), completeAt, manager.id);
          if (job.leaseId) {
            const lease2 = db.leases.find((l) => l.id === job.leaseId);
            const tenant = lease2 && db.tenants.find((t) => t.id === lease2.tenantId);
            if (lease2 && tenant) {
              notify(db, {
                event: "MAINTENANCE_UPDATE",
                channel: "EMAIL",
                tenant,
                date: completeAt,
                relatedRef: { type: "MAINTENANCE_JOB", id: job.id },
                vars: { tenantName: tenant.fullName, unitNo: lease2.unitNo, status: "completed" },
              });
            }
          }
        });
      }
    });
  };

  // Routine jobs spread over the year.
  for (let n = 0; n < 20; n++) {
    const daysAgo = n < 3 ? rng.int(1, 9) : rng.int(12, 340);
    const reported = addDays(today, -daysAgo);
    const recent = daysAgo < 10;
    addJob({
      reported,
      unitId: jobUnitFor(rng.pick(currentIdx.filter((i) => i !== F1 && i !== F2))),
      template: rng.pick(JOB_TEMPLATES),
      status: recent
        ? rng.pick<MaintenanceStatus>(["REQUESTED", "APPROVED", "IN_PROGRESS"])
        : n % 11 === 10
          ? "CANCELLED"
          : "COMPLETED",
      assignee: rng.pick(maintenanceStaff),
    });
  }
  // Tenant damage that is charged to the tenant and invoiced.
  for (const [n, idx] of [3, 7, 12, 21].entries()) {
    addJob({
      reported: addDays(today, -rng.int(25 + n * 20, 60 + n * 55)),
      unitId: jobUnitFor(idx),
      template: CHARGEABLE_TEMPLATES[n],
      status: "COMPLETED",
      chargeable: true,
      assignee: rng.pick(maintenanceStaff),
    });
  }
  // The demo tenant: one completed fix and one open request raised by the tenant.
  const tenantUser = db.users.find((u) => u.role === "TENANT") as User;
  addJob({
    reported: addDays(today, -75),
    unitId: jobUnitFor(0),
    template: JOB_TEMPLATES[7],
    status: "COMPLETED",
    assignee: maintenanceStaff[0],
    requestedBy: tenantUser,
  });
  addJob({
    reported: addDays(today, -3),
    unitId: jobUnitFor(0),
    template: JOB_TEMPLATES[0],
    status: "REQUESTED",
    requestedBy: tenantUser,
  });
  // Units under maintenance have long running jobs.
  for (const [n, unit] of shuffledUnits.slice(31, 34).entries()) {
    addJob({
      reported: addDays(today, -(20 + n * 12)),
      unitId: unit.id,
      template: MAINTENANCE_UNIT_JOBS[n],
      status: "IN_PROGRESS",
      assignee: maintenanceStaff[n % maintenanceStaff.length],
    });
  }

  // ---- Payments plan ---------------------------------------------------------------------
  type PayPlan = { leaseId: Id; amountCents: number | null };
  const payPlans = new Map<IsoDate, PayPlan[]>();
  const planPayment = (date: IsoDate, plan: PayPlan) => {
    if (date > today) return;
    const list = payPlans.get(date) ?? [];
    list.push(plan);
    payPlans.set(date, list);
  };

  const refFor = (method: PaymentMethod): string | null =>
    method === "CASH"
      ? null
      : method === "CHEQUE"
        ? `CHQ ${rng.int(100_000, 999_999)}`
        : method === "CARD"
          ? `POS${rng.int(100_000, 999_999)}`
          : `TRF${rng.int(1_000_000, 9_999_999)}`;

  const executePayment = (date: IsoDate, plan: PayPlan) => {
    const lease = db.leases.find((l) => l.id === plan.leaseId);
    if (!lease || lease.status === "CLOSED" || lease.status === "DRAFT") return;
    const profile = profiles.get(lease.id) as Profile;
    let charges = outstandingCharges(db, lease.id);
    if (profile.kind === "DELINQUENT" && profile.unpaidFromPeriod) {
      const from = profile.unpaidFromPeriod;
      charges = charges.filter((c) => {
        const invoiceId =
          c.targetType === "INVOICE" ? c.id : db.penalties.find((p) => p.id === c.id)?.invoiceId;
        const invoice = db.invoices.find((i) => i.id === invoiceId);
        return !(invoice?.period && invoice.period >= from);
      });
    }
    const outstanding = charges.reduce((sum, c) => sum + c.outstandingCents, 0);
    if (outstanding <= 0) return;
    const method = rng.chance(0.75) ? profile.method : "BANK_TRANSFER";
    const base = {
      leaseId: lease.id,
      method,
      reference: refFor(method),
      paidAt: isoAt(
        date,
        `${String(rng.int(9, 16)).padStart(2, "0")}:${String(rng.int(0, 59)).padStart(2, "0")}:00`,
      ),
      recordedBy: accountant,
    };
    if (plan.amountCents !== null) {
      recordPayment(db, {
        ...base,
        amountCents: Math.min(plan.amountCents, outstanding),
        mode: "AUTO",
      });
    } else if (profile.kind === "DELINQUENT") {
      recordPayment(db, {
        ...base,
        amountCents: outstanding,
        mode: "MANUAL",
        allocations: charges.map((c) => ({
          targetType: c.targetType,
          invoiceId: c.targetType === "INVOICE" ? c.id : undefined,
          penaltyId: c.targetType === "PENALTY" ? c.id : undefined,
          amountCents: c.outstandingCents,
        })),
      });
    } else {
      recordPayment(db, { ...base, amountCents: outstanding, mode: "AUTO" });
    }
  };

  // ---- Recurring expenses ----------------------------------------------------------------
  const addExpense = (
    category: string,
    date: IsoDate,
    rupees: number,
    description: string,
    recurring: boolean,
    receipt: boolean,
  ) => {
    const cat = db.expenseCategories.find((c) => c.name === category) as { id: Id; name: string };
    const id = nextId(db, "exp");
    db.expenses.push({
      id,
      categoryId: cat.id,
      categoryName: cat.name,
      amountCents: rupees * 100,
      date,
      vendor: VENDORS[category] ?? "Vendor",
      description,
      recurring,
      receiptFile: receipt
        ? registerFile(db, {
            name: `Receipt ${category} ${date}.pdf`,
            contentType: "application/pdf",
            sizeBytes: 64_000,
          })
        : null,
      createdById: accountant.id,
    });
  };
  const postMonthlyExpenses = (date: IsoDate, r: Rng) => {
    const label = monthOf(date);
    const monthsAgo =
      Number(currentMonth.slice(0, 4)) * 12 +
      Number(currentMonth.slice(5)) -
      (Number(label.slice(0, 4)) * 12 + Number(label.slice(5)));
    addExpense(
      "Salaries",
      date,
      monthsAgo > 6 ? 385_000 : 410_000,
      `Resident staff salaries ${label}`,
      true,
      false,
    );
    addExpense("Security", date, 210_000, `Security contract ${label}`, true, r.chance(0.4));
    addExpense("Cleaning", date, 95_000, `Cleaning contract ${label}`, true, r.chance(0.4));
    addExpense(
      "Utilities",
      date,
      r.int(152, 191) * 1000,
      `Common area electricity and water ${label}`,
      true,
      true,
    );
    addExpense(
      "Common Area Maintenance",
      date,
      48_000 + r.int(0, 12) * 1000,
      `Lift servicing and garden upkeep ${label}`,
      true,
      r.chance(0.3),
    );
  };

  // ---- Simulation loop -------------------------------------------------------------------
  for (let d = simStart; d <= today; d = addDays(d, 1)) {
    if (dayOfMonth(d) === db.settings.billingDay) {
      const period = addPeriods(monthOf(d), 1);
      const { created } = generateInvoices(db, period, d, d);
      for (const inv of created) {
        const lease = mustFind(db.leases, inv.leaseId, "Lease");
        const profile = profiles.get(lease.id) as Profile;
        if (
          profile.kind === "DELINQUENT" &&
          profile.unpaidFromPeriod &&
          inv.period &&
          inv.period >= profile.unpaidFromPeriod
        )
          continue;
        const kind: ProfileKind = profile.kind === "DELINQUENT" ? "LATE" : profile.kind;
        const effective: ProfileKind = kind === "PUNCTUAL" && rng.chance(0.08) ? "LATE" : kind;
        if (effective === "PUNCTUAL") {
          planPayment(addDays(inv.dueDate, -rng.int(0, 3)), {
            leaseId: lease.id,
            amountCents: null,
          });
        } else if (effective === "LATE") {
          planPayment(addDays(inv.dueDate, rng.int(2, 18)), {
            leaseId: lease.id,
            amountCents: null,
          });
        } else {
          const part = Math.floor((inv.amountCents * rng.int(55, 70)) / 100 / 100_000) * 100_000;
          planPayment(addDays(inv.dueDate, rng.int(0, 4)), {
            leaseId: lease.id,
            amountCents: part,
          });
          planPayment(addDays(inv.dueDate, rng.int(12, 24)), {
            leaseId: lease.id,
            amountCents: null,
          });
        }
      }
    }
    applyRentRevisions(db, d);
    for (const fn of events.get(d) ?? []) fn();
    accruePenalties(db, d);
    for (const plan of payPlans.get(d) ?? []) executePayment(d, plan);
    sendReminders(db, d);
    sendExpiryAlerts(db, d);
    if (dayOfMonth(d) === 1) postMonthlyExpenses(d, rng);
    if (dayOfMonth(d) === 15 && [3, 6, 9, 12].includes(Number(d.slice(5, 7)))) {
      addExpense("Taxes", d, 240_000, `Quarterly rates ${monthOf(d)}`, false, true);
    }
    if (d === `${addPeriods(currentMonth, -8)}-10`) {
      addExpense("Other", d, 480_000, "Annual building insurance premium", false, true);
    }
  }

  // ---- Due-state demo: tenant2@rms.lk owes overdue rent with penalties and is moving out. -----
  // The move-out inspection is signed by both. The settlement waits on the tenant signature.
  {
    const lease = leaseOf.get(DUE_DEMO) as Lease;
    startMoveOut(db, lease, addDays(today, 5));
    const { inspection } = createInspection(
      db,
      {
        leaseId: lease.id,
        type: "MOVE_OUT",
        date: today,
        inspectorId: manager.id,
        notes: "Move-out inspection with tenant present.",
      },
      today,
    );
    completeInspection(db, inspection);
    const stamp = isoAt(today, "10:30:00");
    for (const [name, signerType] of [
      [lease.tenantName, "TENANT"],
      [manager.name, "MANAGER"],
    ] as const) {
      signInspection(db, inspection, {
        signerType,
        signerName: name,
        imageDataUrl: signatureDataUrl(name),
        at: stamp,
        ip: "10.0.4.50",
      });
    }
    const settlement = calculateSettlement(db, lease.id, isoAt(today, "11:00:00"));
    signSettlement(db, settlement, {
      signerType: "MANAGER",
      signerName: manager.name,
      imageDataUrl: signatureDataUrl(manager.name),
      at: isoAt(today, "11:05:00"),
      ip: "10.0.4.21",
    });
  }

  // ---- Waivers, in app notifications and audit trail -------------------------------------------
  const waivable = db.penalties.filter(
    (p) =>
      p.status === "ACCRUED" &&
      p.date >= addDays(today, -40) &&
      db.leases.find((l) => l.id === p.leaseId)?.status === "ACTIVE",
  );
  const seenLeases = new Set<Id>();
  for (const penalty of waivable) {
    if (seenLeases.has(penalty.leaseId) || seenLeases.size >= 2) continue;
    seenLeases.add(penalty.leaseId);
    waivePenalty(
      db,
      penalty,
      seenLeases.size === 1
        ? "Bank transfer delayed by a public holiday"
        : "Goodwill, first late payment in two years",
      admin,
      isoAt(today, "10:15:00"),
    );
  }

  for (const user of db.users) {
    const items: [string, string, string][] =
      user.role === "TENANT"
        ? [
            [
              "PAYMENT_REMINDER",
              "Rent is due soon",
              "Your next rent invoice is due in a few days.",
            ],
            ["RECEIPT_ISSUED", "Payment received", "Thank you. Your receipt is ready to view."],
          ]
        : user.role === "MAINTENANCE"
          ? [
              ["MAINTENANCE_UPDATE", "New job assigned", "A maintenance job was assigned to you."],
              ["MAINTENANCE_UPDATE", "Job scheduled", "A visit is scheduled for tomorrow."],
            ]
          : [
              [
                "OVERDUE_NOTICE",
                "Overdue invoices need follow up",
                "Several rent invoices are overdue and accruing penalties.",
              ],
              [
                "LEASE_EXPIRY_30",
                "Leases expiring within 30 days",
                "Review renewals for leases ending this month.",
              ],
              [
                "MAINTENANCE_UPDATE",
                "Maintenance request awaiting approval",
                "A tenant raised a new request.",
              ],
              [
                "RECEIPT_ISSUED",
                "Payment recorded",
                "A payment was recorded and a receipt issued.",
              ],
            ];
    items.forEach(([event, subject, body], i) => {
      const stamp = isoAt(addDays(today, -i), `${String(8 + i).padStart(2, "0")}:30:00`);
      db.notifications.push({
        id: nextId(db, "ntf"),
        channel: "IN_APP",
        event: event as "OVERDUE_NOTICE",
        tenantId: user.tenantId,
        userId: user.id,
        recipient: user.email,
        subject,
        body,
        status: i < 2 ? "SENT" : "READ",
        failureReason: null,
        relatedRef: null,
        createdAt: stamp,
        sentAt: stamp,
        readAt: i < 2 ? null : stamp,
      });
    });
  }

  for (const user of db.users.filter((u) => u.role !== "TENANT")) {
    for (let k = 0; k < 4; k++) {
      addAudit(db, {
        user,
        action: "LOGIN",
        entity: "Session",
        entityId: null,
        at: isoAt(addDays(today, -k * 3), `08:${10 + k}:00`),
        ip: "10.0.4.21",
      });
    }
  }
  for (const payment of db.payments.filter((p) => p.method !== "DEPOSIT_ADJUSTMENT").slice(-25)) {
    addAudit(db, {
      user: accountant,
      action: "PAYMENT",
      entity: "Payment",
      entityId: payment.id,
      at: payment.paidAt,
      after: {
        leaseId: payment.leaseId,
        amount: formatMoney(payment.amountCents),
        method: payment.method,
      },
    });
  }
  for (const lease of db.leases.filter((l) => l.startDate >= addMonths(today, -12))) {
    addAudit(db, {
      user: manager,
      action: "CREATE",
      entity: "Lease",
      entityId: lease.id,
      at: lease.createdAt,
      after: { unitNo: lease.unitNo, tenantName: lease.tenantName },
    });
  }
  for (const penalty of db.penalties.filter((p) => p.status === "WAIVED")) {
    addAudit(db, {
      user: admin,
      action: "WAIVE",
      entity: "Penalty",
      entityId: penalty.id,
      at: penalty.waivedAt ?? isoAt(today, "10:15:00"),
      before: { status: "ACCRUED", amountCents: penalty.amountCents },
      after: { status: "WAIVED", reason: penalty.waiveReason },
    });
  }
  for (const s of db.settlements.filter((x) => x.approvedAt)) {
    addAudit(db, {
      user: manager,
      action: "APPROVE",
      entity: "DepositSettlement",
      entityId: s.id,
      at: s.approvedAt ?? isoAt(today, "10:00:00"),
      after: { refundCents: s.refundCents },
    });
  }
  db.auditLogs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  refresh(db, today);
  return db;
}

function diffMonths(from: IsoDate, to: IsoDate): number {
  return (
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
    (Number(to.slice(5, 7)) - Number(from.slice(5, 7)))
  );
}
