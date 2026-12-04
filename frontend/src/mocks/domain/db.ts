import type {
  AgreementDocument,
  AuditAction,
  AuditLog,
  BillingSettings,
  Cents,
  CostLine,
  DepositSettlement,
  EntityRef,
  FileRef,
  Expense,
  ExpenseCategory,
  Id,
  Inspection,
  InspectionLine,
  InventoryItem,
  Invoice,
  InvoiceLineItem,
  IsoDate,
  IsoDateTime,
  Lease,
  LedgerEntry,
  LedgerEntryType,
  MaintenanceJob,
  Notification,
  NotificationChannel,
  NotificationEvent,
  NotificationPreferences,
  NotificationTemplate,
  Payment,
  PaymentAllocation,
  Penalty,
  Property,
  Receipt,
  ReminderSchedule,
  RentRevision,
  RoleRecord,
  Signature,
  Tenant,
  Unit,
  User,
} from "@/lib/api/types";
import { formatDate } from "@/lib/utils/date";
import { isoAt } from "../util/dates";

/** In memory database. Records are stored in API shape, volatile fields are refreshed on read. */
export interface Db {
  /** Business date the seed was built for. Handlers use the live clock for new records. */
  today: IsoDate;
  counters: Record<string, number>;
  settings: BillingSettings;
  reminders: ReminderSchedule;
  /** Channels each tenant has turned off. A tenant without an entry gets every channel. */
  notificationPrefs: Record<Id, NotificationPreferences>;
  users: User[];
  roles: RoleRecord[];
  auditLogs: AuditLog[];
  properties: Property[];
  units: Unit[];
  tenants: Tenant[];
  leases: Lease[];
  agreements: AgreementDocument[];
  invoices: Invoice[];
  payments: Payment[];
  allocations: PaymentAllocation[];
  receipts: Receipt[];
  ledger: LedgerEntry[];
  penalties: Penalty[];
  revisions: RentRevision[];
  jobs: MaintenanceJob[];
  costLines: CostLine[];
  /** Photos attached to maintenance jobs. */
  jobPhotos: { jobId: Id; file: FileRef }[];
  /** Invoice line snapshots, written when a maintenance invoice is generated. */
  invoiceLines: (InvoiceLineItem & { invoiceId: Id })[];
  expenseCategories: ExpenseCategory[];
  expenses: Expense[];
  inventory: InventoryItem[];
  inspections: Inspection[];
  inspectionLines: InspectionLine[];
  signatures: Signature[];
  settlements: DepositSettlement[];
  notifications: Notification[];
  templates: NotificationTemplate[];
  /** Registry of stored files, served by GET /files/{id}. */
  files: FileRef[];
  /** First date for which the simulation records notifications, to keep the log a sane size. */
  notifyFrom: IsoDate;
}

export const DEFAULT_SETTINGS: BillingSettings = {
  billingDay: 25,
  penaltyRateBps: 100,
  penaltyGraceDays: 5,
  penaltyCapPct: 30,
  rentIncreaseBps: 1000,
};

export const DEFAULT_REMINDERS: ReminderSchedule = {
  daysBeforeDue: 3,
  onDueDate: true,
  overdueEveryDays: 0,
  expiry90: true,
  expiry60: true,
  expiry30: true,
};

export function createEmptyDb(today: IsoDate): Db {
  return {
    today,
    counters: {},
    settings: { ...DEFAULT_SETTINGS },
    reminders: { ...DEFAULT_REMINDERS },
    notificationPrefs: {},
    users: [],
    roles: [],
    auditLogs: [],
    properties: [],
    units: [],
    tenants: [],
    leases: [],
    agreements: [],
    invoices: [],
    payments: [],
    allocations: [],
    receipts: [],
    ledger: [],
    penalties: [],
    revisions: [],
    jobs: [],
    costLines: [],
    jobPhotos: [],
    invoiceLines: [],
    expenseCategories: [],
    expenses: [],
    inventory: [],
    inspections: [],
    inspectionLines: [],
    signatures: [],
    settlements: [],
    notifications: [],
    templates: [],
    files: [],
    notifyFrom: "0000-00-00",
  };
}

/** "inv_0001" style ids. */
export function nextId(db: Db, prefix: string): Id {
  const n = (db.counters[prefix] = (db.counters[prefix] ?? 0) + 1);
  return `${prefix}_${String(n).padStart(4, "0")}`;
}

/** "INV-2026-000123". Sequence restarts each year. */
export function nextNumber(db: Db, prefix: string, year: string, width = 6): string {
  const key = `${prefix}-${year}`;
  const n = (db.counters[key] = (db.counters[key] ?? 0) + 1);
  return `${prefix}-${year}-${String(n).padStart(width, "0")}`;
}

/**
 * Appends a ledger entry. Entries are never edited, only reversed.
 * `balanceAfterCents` is the running balance, positive means the tenant owes money.
 */
export function postLedger(
  db: Db,
  entry: {
    leaseId: Id;
    type: LedgerEntryType;
    debitCents?: Cents;
    creditCents?: Cents;
    description: string;
    sourceRef: EntityRef;
    date: IsoDate;
    time?: string;
  },
): LedgerEntry {
  const debitCents = entry.debitCents ?? 0;
  const creditCents = entry.creditCents ?? 0;
  const last = lastLedgerBalance(db, entry.leaseId);
  const record: LedgerEntry = {
    id: nextId(db, "led"),
    leaseId: entry.leaseId,
    type: entry.type,
    debitCents,
    creditCents,
    balanceAfterCents: last + debitCents - creditCents,
    description: entry.description,
    sourceRef: entry.sourceRef,
    createdAt: isoAt(entry.date, entry.time ?? "01:00:00"),
  };
  db.ledger.push(record);
  return record;
}

export function lastLedgerBalance(db: Db, leaseId: Id): Cents {
  for (let i = db.ledger.length - 1; i >= 0; i--) {
    if (db.ledger[i].leaseId === leaseId) return db.ledger[i].balanceAfterCents;
  }
  return 0;
}

export function addAudit(
  db: Db,
  entry: {
    user: { id: Id; name: string } | null;
    action: AuditAction;
    entity: string;
    entityId: Id | null;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    at: IsoDateTime;
    ip?: string;
  },
): AuditLog {
  const log: AuditLog = {
    id: nextId(db, "aud"),
    userId: entry.user?.id ?? null,
    userName: entry.user?.name ?? null,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    before: entry.before ?? null,
    after: entry.after ?? null,
    ip: entry.ip ?? "10.0.4.21",
    createdAt: entry.at,
  };
  db.auditLogs.push(log);
  return log;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function renderTemplate(template: string, vars: Record<string, string>): string {
  // Placeholders are snake_case in templates ({{tenant_name}}), the values are keyed camelCase.
  // Dates are always shown to tenants as "02 Dec 2026", never ISO.
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const camel = key.replace(/_([a-z])/g, (_m, c: string) => c.toUpperCase());
    const value = vars[camel] ?? vars[key] ?? "";
    return ISO_DATE.test(value) ? formatDate(value) : value;
  });
}

/** Critical notices always go out by email, whatever the tenant's preferences say. */
export const CRITICAL_EVENTS: readonly NotificationEvent[] = [
  "OVERDUE_NOTICE",
  "RENT_REVISION_NOTICE",
  "SETTLEMENT_STATEMENT",
];

/**
 * True when the tenant has not switched this channel off. In app alerts are always allowed, and so
 * is email for a critical event (other channels still follow the preferences).
 */
export function channelAllowed(
  db: Db,
  tenantId: Id,
  channel: NotificationChannel,
  event?: NotificationEvent,
): boolean {
  if (channel === "EMAIL" && event && CRITICAL_EVENTS.includes(event)) return true;
  const prefs = db.notificationPrefs[tenantId];
  if (!prefs) return true;
  if (channel === "EMAIL") return prefs.email;
  if (channel === "SMS") return prefs.sms;
  if (channel === "WHATSAPP") return prefs.whatsapp;
  return true;
}

/** Queues a notification using the active template for the event and channel. */
export function notify(
  db: Db,
  input: {
    event: NotificationEvent;
    channel: NotificationChannel;
    tenant: Pick<Tenant, "id" | "phone" | "email" | "whatsapp">;
    vars: Record<string, string>;
    relatedRef?: EntityRef;
    date: IsoDate;
    force?: boolean;
    bodyOverride?: string;
  },
): Notification | null {
  if (!input.force && input.date < db.notifyFrom) return null;
  const template = db.templates.find(
    (t) => t.event === input.event && t.channel === input.channel && t.active,
  );
  if (!template && !input.bodyOverride) return null;
  // Tenant channel preferences apply to every send, manual ones included.
  if (!channelAllowed(db, input.tenant.id, input.channel, input.event)) return null;
  const recipient =
    input.channel === "EMAIL"
      ? input.tenant.email
      : input.channel === "WHATSAPP"
        ? (input.tenant.whatsapp ?? input.tenant.phone)
        : input.tenant.phone;
  const at = isoAt(input.date, "09:05:00");
  const record: Notification = {
    id: nextId(db, "ntf"),
    channel: input.channel,
    event: input.event,
    tenantId: input.tenant.id,
    userId: null,
    recipient,
    subject: renderTemplate(template?.subject ?? "", input.vars),
    body: input.bodyOverride ?? renderTemplate(template?.body ?? "", input.vars),
    status: "DELIVERED",
    failureReason: null,
    relatedRef: input.relatedRef ?? null,
    createdAt: at,
    sentAt: at,
    readAt: null,
  };
  db.notifications.push(record);
  return record;
}
