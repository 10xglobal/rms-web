import type {
  ActivityItem,
  DashboardSummary,
  Invoice,
  InvoiceStatus,
  Tenant,
  Unit,
  UnitStatus,
  User,
} from "@/lib/api/types";

/** Demo accounts for the mock login. Any password of 4+ characters is accepted. */
export const MOCK_USERS: User[] = [
  { id: "u1", name: "Nimal Perera", email: "admin@rms.lk", role: "SUPER_ADMIN" },
  { id: "u2", name: "Sanduni Fernando", email: "manager@rms.lk", role: "MANAGER" },
  { id: "u3", name: "Kasun Jayasuriya", email: "accountant@rms.lk", role: "ACCOUNTANT" },
  { id: "u4", name: "Ruwan Silva", email: "maintenance@rms.lk", role: "MAINTENANCE" },
  { id: "u5", name: "Dilani Wickramasinghe", email: "tenant@rms.lk", role: "TENANT" },
];

const UNIT_STATUSES: UnitStatus[] = [
  "OCCUPIED",
  "OCCUPIED",
  "OCCUPIED",
  "VACANT",
  "MAINTENANCE",
  "RESERVED",
];

export const MOCK_UNITS: Unit[] = Array.from({ length: 36 }, (_, i) => {
  const block = ["A", "B", "C"][i % 3];
  const floor = Math.floor(i / 9) + 1;
  const bedrooms = (i % 3) + 1;
  return {
    id: `unit-${i + 1}`,
    code: `${block}-${floor}${String((i % 9) + 1).padStart(2, "0")}`,
    block,
    floor,
    bedrooms,
    status: UNIT_STATUSES[i % UNIT_STATUSES.length],
    // Integer cents: Rs. 45,000.00 base plus Rs. 15,000.00 per extra bedroom.
    monthlyRentCents: (45_000 + (bedrooms - 1) * 15_000) * 100,
  };
});

const FIRST_NAMES = [
  "Amal",
  "Nadeesha",
  "Chamara",
  "Ishara",
  "Thilini",
  "Pradeep",
  "Hasini",
  "Lakmal",
  "Sewwandi",
  "Roshan",
];
const LAST_NAMES = [
  "Perera",
  "Fernando",
  "Silva",
  "Jayawardena",
  "Gunasekara",
  "Rajapaksa",
  "Bandara",
  "Weerasinghe",
];

export const MOCK_TENANTS: Tenant[] = Array.from({ length: 28 }, (_, i) => {
  const occupied = MOCK_UNITS.filter((u) => u.status === "OCCUPIED");
  const first = FIRST_NAMES[i % FIRST_NAMES.length];
  const last = LAST_NAMES[(i * 3) % LAST_NAMES.length];
  return {
    id: `tenant-${i + 1}`,
    fullName: `${first} ${last}`,
    nationalId: `19${80 + (i % 20)}${String(100_000_00 + i * 7919).slice(0, 8)}V`,
    phone: `+94 77 ${String(1_000_000 + i * 13_337).slice(0, 3)} ${String(1_000 + i * 37).slice(0, 4)}`,
    email: `${first.toLowerCase()}.${last.toLowerCase()}@example.lk`,
    unitCode: i < occupied.length ? occupied[i].code : null,
    status: i % 9 === 8 ? "NOTICE" : i % 11 === 10 ? "FORMER" : "ACTIVE",
  };
});

const INVOICE_STATUSES: InvoiceStatus[] = [
  "PAID",
  "PAID",
  "SENT",
  "PARTLY_PAID",
  "OVERDUE",
  "DRAFT",
];

export const MOCK_INVOICES: Invoice[] = Array.from({ length: 40 }, (_, i) => {
  const unit = MOCK_UNITS[i % MOCK_UNITS.length];
  const tenant = MOCK_TENANTS[i % MOCK_TENANTS.length];
  const status = INVOICE_STATUSES[i % INVOICE_STATUSES.length];
  const amountCents = unit.monthlyRentCents;
  const paidCents =
    status === "PAID" ? amountCents : status === "PARTLY_PAID" ? Math.floor(amountCents / 2) : 0;
  const month = 12 - (i % 4);
  return {
    id: `inv-${i + 1}`,
    number: `INV-2026-${String(1000 + i)}`,
    tenantName: tenant.fullName,
    unitCode: unit.code,
    issueDate: `2026-${String(month).padStart(2, "0")}-01T00:00:00+05:30`,
    dueDate: `2026-${String(month).padStart(2, "0")}-10T00:00:00+05:30`,
    amountCents,
    paidCents,
    status,
  };
});

const ACTIVITY: ActivityItem[] = [
  {
    id: "a1",
    title: "Payment received",
    description: "A-102 paid Rs. 60,000.00 by bank transfer",
    at: "2026-12-02T09:12:00+05:30",
    tone: "green",
  },
  {
    id: "a2",
    title: "Maintenance request",
    description: "B-205 reported a leaking tap",
    at: "2026-12-02T08:40:00+05:30",
    tone: "orange",
  },
  {
    id: "a3",
    title: "Invoice overdue",
    description: "C-301 invoice INV-2026-1004 is 5 days late",
    at: "2026-12-01T17:05:00+05:30",
    tone: "red",
  },
  {
    id: "a4",
    title: "Lease signed",
    description: "A-304 new lease for 12 months",
    at: "2026-12-01T11:30:00+05:30",
    tone: "blue",
  },
  {
    id: "a5",
    title: "Inspection completed",
    description: "B-108 move-out inspection finished",
    at: "2026-11-30T15:20:00+05:30",
    tone: "purple",
  },
];

export function buildDashboardSummary(): DashboardSummary {
  const occupiedUnits = MOCK_UNITS.filter((u) => u.status === "OCCUPIED").length;
  const totalUnits = MOCK_UNITS.length;
  const months = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
  return {
    occupiedUnits,
    vacantUnits: MOCK_UNITS.filter((u) => u.status === "VACANT").length,
    totalUnits,
    collectedThisMonthCents: 1_485_000_00,
    outstandingCents: 312_500_00,
    expiringLeases: 4,
    collectionRatePct: 82,
    monthlyCollections: months.map((month, i) => ({
      month,
      billedCents: (1_700_000 + i * 20_000) * 100,
      collectedCents: (1_520_000 + ((i * 53_000) % 170_000)) * 100,
    })),
    recentActivity: ACTIVITY,
  };
}
