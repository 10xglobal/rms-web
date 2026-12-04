import type {
  ExpenseCategory,
  NotificationChannel,
  NotificationEvent,
  NotificationTemplate,
  Role,
  RoleRecord,
  User,
} from "@/lib/api/types";
import { isoAt } from "../util/dates";
import type { Db } from "../domain/db";
import { nextId } from "../domain/db";

/** Demo staff accounts. The mock accepts any password of 4 or more characters. */
export const STAFF: Pick<User, "name" | "email" | "role" | "phone">[] = [
  { name: "Nimal Perera", email: "admin@rms.lk", role: "SUPER_ADMIN", phone: "+94 77 312 4401" },
  { name: "Sanduni Fernando", email: "manager@rms.lk", role: "MANAGER", phone: "+94 71 450 2290" },
  {
    name: "Kasun Jayasuriya",
    email: "accountant@rms.lk",
    role: "ACCOUNTANT",
    phone: "+94 76 884 1120",
  },
  {
    name: "Ruwan Silva",
    email: "maintenance@rms.lk",
    role: "MAINTENANCE",
    phone: "+94 70 221 9087",
  },
  {
    name: "Chaminda Rathnayake",
    email: "chaminda@rms.lk",
    role: "MAINTENANCE",
    phone: "+94 78 660 3315",
  },
  {
    name: "Harini Abeywickrama",
    email: "harini@rms.lk",
    role: "MANAGER",
    phone: "+94 72 905 6643",
  },
];

const ROLE_DEFS: Record<Role, { name: string; description: string; permissions: string[] }> = {
  SUPER_ADMIN: {
    name: "Super Admin",
    description: "Full access including users, settings, penalty waivers and approvals.",
    permissions: [
      "users:manage",
      "settings:manage",
      "tenants:write",
      "leases:write",
      "invoices:write",
      "payments:write",
      "penalties:waive",
      "maintenance:write",
      "expenses:write",
      "reports:read",
      "inventory:write",
      "inspections:write",
      "settlements:approve",
      "audit:read",
    ],
  },
  MANAGER: {
    name: "Manager",
    description: "Runs daily operations: tenants, leases, maintenance, inventory and settlements.",
    permissions: [
      "tenants:write",
      "leases:write",
      "invoices:read",
      "payments:read",
      "maintenance:write",
      "expenses:read",
      "reports:read",
      "inventory:write",
      "inspections:write",
      "settlements:approve",
    ],
  },
  ACCOUNTANT: {
    name: "Accountant",
    description:
      "Billing, payments, expenses and financial reports. Read only on tenants and leases.",
    permissions: [
      "tenants:read",
      "leases:read",
      "invoices:write",
      "payments:write",
      "expenses:write",
      "reports:read",
      "maintenance:read",
      "inventory:read",
      "settlements:complete",
    ],
  },
  MAINTENANCE: {
    name: "Maintenance",
    description: "Works on assigned maintenance jobs and updates inventory and inspections.",
    permissions: [
      "maintenance:update-assigned",
      "inventory:update",
      "inspections:update",
      "units:read",
    ],
  },
  TENANT: {
    name: "Tenant",
    description: "Own lease, invoices, receipts and requests. Signs inspections and settlements.",
    permissions: [
      "own:leases:read",
      "own:invoices:read",
      "own:payments:read",
      "own:maintenance:request",
      "own:inspections:sign",
      "own:settlements:sign",
    ],
  },
};

export function seedRoles(db: Db): void {
  db.roles = (Object.keys(ROLE_DEFS) as Role[]).map((code): RoleRecord => ({
    id: nextId(db, "role"),
    code,
    ...ROLE_DEFS[code],
  }));
}

export const EXPENSE_CATEGORY_DEFS: Omit<ExpenseCategory, "id">[] = [
  { name: "Common Area Maintenance", recurringDefault: true },
  { name: "Taxes", recurringDefault: false },
  { name: "Salaries", recurringDefault: true },
  { name: "Utilities", recurringDefault: true },
  { name: "Security", recurringDefault: true },
  { name: "Cleaning", recurringDefault: true },
  { name: "Repairs", recurringDefault: false },
  { name: "Other", recurringDefault: false },
];

interface TemplateDef {
  event: NotificationEvent;
  channel: NotificationChannel;
  name: string;
  subject: string;
  body: string;
}

const TEMPLATE_DEFS: TemplateDef[] = [
  {
    event: "PAYMENT_REMINDER",
    channel: "SMS",
    name: "Rent due reminder (SMS)",
    subject: "Rent reminder",
    body: "Dear {{tenant_name}}, rent of {{amount}} for unit {{unit_no}} is due on {{due_date}}. Thank you. Lakeview Residencies",
  },
  {
    event: "PAYMENT_REMINDER",
    channel: "WHATSAPP",
    name: "Rent due reminder (WhatsApp)",
    subject: "Rent reminder",
    body: "Hello {{tenant_name}}, a friendly reminder that invoice {{invoice_no}} for {{amount}} is due on {{due_date}}.",
  },
  {
    event: "PAYMENT_DUE_TODAY",
    channel: "SMS",
    name: "Rent due today (SMS)",
    subject: "Rent due today",
    body: "Dear {{tenant_name}}, rent of {{amount}} for unit {{unit_no}} is due today. Lakeview Residencies",
  },
  {
    event: "OVERDUE_NOTICE",
    channel: "EMAIL",
    name: "Overdue notice (Email)",
    subject: "Overdue rent: unit {{unit_no}}",
    body: "Dear {{tenant_name}}, invoice {{invoice_no}} of {{amount}} was due on {{due_date}} and is now overdue. A late penalty of 1% per day applies to the overdue balance. Please settle it promptly.",
  },
  {
    event: "OVERDUE_NOTICE",
    channel: "SMS",
    name: "Overdue notice (SMS)",
    subject: "Overdue rent",
    body: "Dear {{tenant_name}}, rent of {{amount}} for unit {{unit_no}} is overdue. Late penalties are accruing daily.",
  },
  {
    event: "RENT_REVISION_NOTICE",
    channel: "EMAIL",
    name: "Annual rent revision notice",
    subject: "Rent revision for unit {{unit_no}}",
    body: "Dear {{tenant_name}}, as per your lease the annual rent revision applies from {{effective_date}}. Your monthly rent changes from {{old_rent}} to {{new_rent}}. A formal notice is attached.",
  },
  {
    event: "LEASE_EXPIRY_90",
    channel: "EMAIL",
    name: "Lease expiry, 90 days",
    subject: "Your lease ends in 90 days",
    body: "Dear {{tenant_name}}, your lease for unit {{unit_no}} ends on {{end_date}} ({{days}} days). Please contact the office to discuss renewal.",
  },
  {
    event: "LEASE_EXPIRY_60",
    channel: "EMAIL",
    name: "Lease expiry, 60 days",
    subject: "Your lease ends in 60 days",
    body: "Dear {{tenant_name}}, your lease for unit {{unit_no}} ends on {{end_date}} ({{days}} days). Please confirm whether you wish to renew.",
  },
  {
    event: "LEASE_EXPIRY_30",
    channel: "EMAIL",
    name: "Lease expiry, 30 days",
    subject: "Your lease ends in 30 days",
    body: "Dear {{tenant_name}}, your lease for unit {{unit_no}} ends on {{end_date}} ({{days}} days). Renewal or move-out arrangements are now due.",
  },
  {
    event: "RECEIPT_ISSUED",
    channel: "EMAIL",
    name: "Payment receipt",
    subject: "Receipt {{receipt_no}}",
    body: "Dear {{tenant_name}}, we received {{amount}} for unit {{unit_no}}. Receipt {{receipt_no}} is attached. Thank you.",
  },
  {
    event: "MONTHLY_STATEMENT",
    channel: "EMAIL",
    name: "Monthly statement",
    subject: "Your account statement",
    body: "Dear {{tenant_name}}, your statement for unit {{unit_no}} is attached.",
  },
  {
    event: "MAINTENANCE_UPDATE",
    channel: "SMS",
    name: "Maintenance update (SMS)",
    subject: "Maintenance update",
    body: "Dear {{tenant_name}}, your maintenance request for unit {{unit_no}} is now {{status}}.",
  },
  {
    event: "SETTLEMENT_STATEMENT",
    channel: "EMAIL",
    name: "Deposit settlement statement",
    subject: "Deposit settlement for unit {{unit_no}}",
    body: "Dear {{tenant_name}}, your deposit settlement for unit {{unit_no}} is complete. Outcome: {{outcome}} of {{refund}}. The detailed statement is attached.",
  },
];

export function seedTemplates(db: Db, date: string): void {
  db.templates = TEMPLATE_DEFS.map((def): NotificationTemplate => {
    const variables = [
      ...new Set([...(def.subject + def.body).matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1])),
    ];
    return {
      id: nextId(db, "tpl"),
      ...def,
      active: true,
      variables,
      updatedAt: isoAt(date, "09:00:00"),
    };
  });
}
