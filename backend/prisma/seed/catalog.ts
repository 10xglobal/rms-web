/**
 * Reference data for the seed, copied from frontend/src/mocks/seed/catalog.ts (handover 9.1, 9.2).
 * Template bodies are verbatim: the frontend screens and the Playwright tests were built on them.
 */
import type { NotificationChannel, NotificationEvent, Role } from '@prisma/client';

export const DEMO_PASSWORD = 'demo1234';

export const STAFF: { name: string; email: string; role: Role; phone: string }[] = [
  { name: 'Nimal Perera', email: 'admin@rms.lk', role: 'SUPER_ADMIN', phone: '+94 77 312 4401' },
  { name: 'Sanduni Fernando', email: 'manager@rms.lk', role: 'MANAGER', phone: '+94 71 450 2290' },
  { name: 'Kasun Jayasuriya', email: 'accountant@rms.lk', role: 'ACCOUNTANT', phone: '+94 76 884 1120' },
  { name: 'Ruwan Silva', email: 'maintenance@rms.lk', role: 'MAINTENANCE', phone: '+94 70 221 9087' },
  { name: 'Chaminda Rathnayake', email: 'chaminda@rms.lk', role: 'MAINTENANCE', phone: '+94 78 660 3315' },
  { name: 'Harini Abeywickrama', email: 'harini@rms.lk', role: 'MANAGER', phone: '+94 72 905 6643' },
];

export const PROPERTY = {
  name: 'Lakeview Residencies',
  address: '48/2 Kotte Road, Rajagiriya',
  city: 'Sri Jayawardenepura Kotte',
  district: 'Colombo',
  contactPhone: '+94 11 288 0044',
  contactEmail: 'office@lakeview-residencies.lk',
  bankName: 'Commercial Bank of Ceylon',
  bankAccountName: 'Lakeview Residencies (Pvt) Ltd',
  bankAccountNumber: '8001234567',
  bankBranch: 'Colombo 07',
};

export const ROLE_DEFS: Record<Role, { name: string; description: string; permissions: string[] }> = {
  SUPER_ADMIN: {
    name: 'Super Admin',
    description: 'Full access including users, settings, penalty waivers and approvals.',
    permissions: [
      'users:manage', 'settings:manage', 'tenants:write', 'leases:write', 'invoices:write',
      'payments:write', 'penalties:waive', 'maintenance:write', 'expenses:write', 'reports:read',
      'inventory:write', 'inspections:write', 'settlements:approve', 'audit:read',
    ],
  },
  MANAGER: {
    name: 'Manager',
    description: 'Runs daily operations: tenants, leases, maintenance, inventory and settlements.',
    permissions: [
      'tenants:write', 'leases:write', 'invoices:read', 'payments:read', 'maintenance:write',
      'expenses:read', 'reports:read', 'inventory:write', 'inspections:write', 'settlements:approve',
    ],
  },
  ACCOUNTANT: {
    name: 'Accountant',
    description: 'Billing, payments, expenses and financial reports. Read only on tenants and leases.',
    permissions: [
      'tenants:read', 'leases:read', 'invoices:write', 'payments:write', 'expenses:write',
      'reports:read', 'maintenance:read', 'inventory:read', 'settlements:complete',
    ],
  },
  MAINTENANCE: {
    name: 'Maintenance',
    description: 'Works on assigned maintenance jobs and updates inventory and inspections.',
    permissions: ['maintenance:update-assigned', 'inventory:update', 'inspections:update', 'units:read'],
  },
  TENANT: {
    name: 'Tenant',
    description: 'Own lease, invoices, receipts and requests. Signs inspections and settlements.',
    permissions: [
      'own:leases:read', 'own:invoices:read', 'own:payments:read', 'own:maintenance:request',
      'own:inspections:sign', 'own:settlements:sign',
    ],
  },
};

export const EXPENSE_CATEGORIES: { name: string; recurringDefault: boolean }[] = [
  { name: 'Common Area Maintenance', recurringDefault: true },
  { name: 'Taxes', recurringDefault: false },
  { name: 'Salaries', recurringDefault: true },
  { name: 'Utilities', recurringDefault: true },
  { name: 'Security', recurringDefault: true },
  { name: 'Cleaning', recurringDefault: true },
  { name: 'Repairs', recurringDefault: false },
  { name: 'Other', recurringDefault: false },
];

type TemplateSeed = {
  event: NotificationEvent;
  channel: NotificationChannel;
  name: string;
  subject: string;
  body: string;
};

/** Seeded templates: email and in app only. SMS and WhatsApp are not used for now. */
export const TEMPLATES: TemplateSeed[] = [
  {
    event: 'PAYMENT_REMINDER',
    channel: 'EMAIL',
    name: 'Rent due reminder (Email)',
    subject: 'Rent reminder: unit {{unit_no}}',
    body: 'Dear {{tenant_name}}, a friendly reminder that invoice {{invoice_no}} of {{amount}} for unit {{unit_no}} is due on {{due_date}}. Thank you.',
  },
  {
    event: 'PAYMENT_DUE_TODAY',
    channel: 'EMAIL',
    name: 'Rent due today (Email)',
    subject: 'Rent due today: unit {{unit_no}}',
    body: 'Dear {{tenant_name}}, invoice {{invoice_no}} of {{amount}} for unit {{unit_no}} is due today. Please pay today to avoid a late penalty.',
  },
  {
    event: 'OVERDUE_NOTICE',
    channel: 'EMAIL',
    name: 'Overdue notice (Email)',
    subject: 'Overdue rent: unit {{unit_no}}',
    body: 'Dear {{tenant_name}}, invoice {{invoice_no}} of {{amount}} was due on {{due_date}} and is now overdue. A late penalty of 1% per day applies to the overdue balance. Please settle it promptly.',
  },
  {
    event: 'RENT_REVISION_NOTICE',
    channel: 'EMAIL',
    name: 'Annual rent revision notice',
    subject: 'Rent revision for unit {{unit_no}}',
    body: 'Dear {{tenant_name}}, as per your lease the annual rent revision applies from {{effective_date}}. Your monthly rent changes from {{old_rent}} to {{new_rent}}. A formal notice is attached.',
  },
  {
    event: 'LEASE_EXPIRY_90',
    channel: 'EMAIL',
    name: 'Lease expiry, 90 days',
    subject: 'Your lease ends in 90 days',
    body: 'Dear {{tenant_name}}, your lease for unit {{unit_no}} ends on {{end_date}} ({{days}} days). Please contact the office to discuss renewal.',
  },
  {
    event: 'LEASE_EXPIRY_60',
    channel: 'EMAIL',
    name: 'Lease expiry, 60 days',
    subject: 'Your lease ends in 60 days',
    body: 'Dear {{tenant_name}}, your lease for unit {{unit_no}} ends on {{end_date}} ({{days}} days). Please confirm whether you wish to renew.',
  },
  {
    event: 'LEASE_EXPIRY_30',
    channel: 'EMAIL',
    name: 'Lease expiry, 30 days',
    subject: 'Your lease ends in 30 days',
    body: 'Dear {{tenant_name}}, your lease for unit {{unit_no}} ends on {{end_date}} ({{days}} days). Renewal or move-out arrangements are now due.',
  },
  {
    event: 'RECEIPT_ISSUED',
    channel: 'EMAIL',
    name: 'Payment receipt',
    subject: 'Receipt {{receipt_no}}',
    body: 'Dear {{tenant_name}}, we received {{amount}} for unit {{unit_no}}. Receipt {{receipt_no}} is attached. Thank you.',
  },
  {
    event: 'MONTHLY_STATEMENT',
    channel: 'EMAIL',
    name: 'Monthly statement',
    subject: 'Your account statement',
    body: 'Dear {{tenant_name}}, your statement for unit {{unit_no}} is attached.',
  },
  {
    event: 'MAINTENANCE_UPDATE',
    channel: 'EMAIL',
    name: 'Maintenance update (Email)',
    subject: 'Maintenance update: unit {{unit_no}}',
    body: 'Dear {{tenant_name}}, your maintenance request for unit {{unit_no}} is now {{status}}.',
  },
  {
    event: 'SETTLEMENT_STATEMENT',
    channel: 'EMAIL',
    name: 'Deposit settlement statement',
    subject: 'Deposit settlement for unit {{unit_no}}',
    body: 'Dear {{tenant_name}}, your deposit settlement for unit {{unit_no}} is complete. Outcome: {{outcome}} of {{refund}}. The detailed statement is attached.',
  },
  // In app copies of every tenant event (D9), shown in the tenant's bell.
  {
    event: 'PAYMENT_REMINDER',
    channel: 'IN_APP',
    name: 'Rent due reminder (in app)',
    subject: 'Rent is due on {{due_date}}',
    body: 'Invoice {{invoice_no}} for {{amount}} is due on {{due_date}}.',
  },
  {
    event: 'PAYMENT_DUE_TODAY',
    channel: 'IN_APP',
    name: 'Rent due today (in app)',
    subject: 'Rent is due today',
    body: 'Invoice {{invoice_no}} for {{amount}} is due today.',
  },
  {
    event: 'OVERDUE_NOTICE',
    channel: 'IN_APP',
    name: 'Overdue notice (in app)',
    subject: 'Rent is overdue',
    body: 'Invoice {{invoice_no}} of {{amount}} was due on {{due_date}}. Late penalties apply until it is paid.',
  },
  {
    event: 'RENT_REVISION_NOTICE',
    channel: 'IN_APP',
    name: 'Rent revision (in app)',
    subject: 'Your rent changes on {{effective_date}}',
    body: 'Your monthly rent for unit {{unit_no}} changes from {{old_rent}} to {{new_rent}} from {{effective_date}}.',
  },
  {
    event: 'LEASE_EXPIRY_90',
    channel: 'IN_APP',
    name: 'Lease expiry, 90 days (in app)',
    subject: 'Your lease ends in 90 days',
    body: 'Your lease for unit {{unit_no}} ends on {{end_date}}. Contact the office to discuss renewal.',
  },
  {
    event: 'LEASE_EXPIRY_60',
    channel: 'IN_APP',
    name: 'Lease expiry, 60 days (in app)',
    subject: 'Your lease ends in 60 days',
    body: 'Your lease for unit {{unit_no}} ends on {{end_date}}. Please confirm whether you wish to renew.',
  },
  {
    event: 'LEASE_EXPIRY_30',
    channel: 'IN_APP',
    name: 'Lease expiry, 30 days (in app)',
    subject: 'Your lease ends in 30 days',
    body: 'Your lease for unit {{unit_no}} ends on {{end_date}}. Renewal or move-out arrangements are now due.',
  },
  {
    event: 'RECEIPT_ISSUED',
    channel: 'IN_APP',
    name: 'Payment received (in app)',
    subject: 'Payment received',
    body: 'We received {{amount}}. Receipt {{receipt_no}} is ready to view.',
  },
  {
    event: 'MONTHLY_STATEMENT',
    channel: 'IN_APP',
    name: 'Monthly statement (in app)',
    subject: 'Your statement is ready',
    body: 'Your account statement for unit {{unit_no}} is ready to view.',
  },
  {
    event: 'MAINTENANCE_UPDATE',
    channel: 'IN_APP',
    name: 'Maintenance update (in app)',
    subject: 'Maintenance update',
    body: 'Your maintenance request for unit {{unit_no}} is now {{status}}.',
  },
  {
    event: 'SETTLEMENT_STATEMENT',
    channel: 'IN_APP',
    name: 'Deposit settlement (in app)',
    subject: 'Your deposit settlement is complete',
    body: 'Outcome for unit {{unit_no}}: {{outcome}} of {{refund}}.',
  },
];

/**
 * The two demo tenant profiles behind tenant@rms.lk and tenant2@rms.lk (handover 9.1). Their
 * units, leases and history arrive with the portfolio and billing slices.
 */
export const DEMO_TENANTS = [
  {
    login: 'tenant@rms.lk',
    fullName: 'Dilani Wickramasinghe',
    idType: 'NIC' as const,
    idNumber: '199258701234',
    phone: '+94 77 482 1190',
    email: 'tenant@rms.lk',
    whatsapp: '+94 77 482 1190',
    address: '12/4, Kotte Road, Rajagiriya',
    emergencyName: 'Sunil Wickramasinghe',
    emergencyPhone: '+94 71 553 2087',
    emergencyRelationship: 'Father',
  },
  {
    login: 'tenant2@rms.lk',
    fullName: 'Hasini Karunaratne',
    idType: 'NIC' as const,
    idNumber: '927430215V',
    phone: '+94 76 219 8834',
    email: 'hasini.karunaratne@gmail.com',
    whatsapp: '+94 76 219 8834',
    address: '88/3, High Level Road, Nugegoda',
    emergencyName: 'Kamala Karunaratne',
    emergencyPhone: '+94 72 664 0193',
    emergencyRelationship: 'Mother',
  },
];

/**
 * SMS and WhatsApp templates. Not seeded, so no text message is ever queued. The delivery code is
 * kept and these are used by the tests that cover it. To turn text messages on later, add these
 * rows to NotificationTemplate and set SMS_DRIVER or WHATSAPP_DRIVER.
 */
export const TEXT_TEMPLATES: TemplateSeed[] = [
  {
    event: 'PAYMENT_REMINDER',
    channel: 'SMS',
    name: 'Rent due reminder (SMS)',
    subject: 'Rent reminder',
    body: 'Dear {{tenant_name}}, rent of {{amount}} for unit {{unit_no}} is due on {{due_date}}. Thank you. Lakeview Residencies',
  },
  {
    event: 'PAYMENT_REMINDER',
    channel: 'WHATSAPP',
    name: 'Rent due reminder (WhatsApp)',
    subject: 'Rent reminder',
    body: 'Hello {{tenant_name}}, a friendly reminder that invoice {{invoice_no}} for {{amount}} is due on {{due_date}}.',
  },
  {
    event: 'PAYMENT_DUE_TODAY',
    channel: 'SMS',
    name: 'Rent due today (SMS)',
    subject: 'Rent due today',
    body: 'Dear {{tenant_name}}, rent of {{amount}} for unit {{unit_no}} is due today. Lakeview Residencies',
  },
  {
    event: 'OVERDUE_NOTICE',
    channel: 'SMS',
    name: 'Overdue notice (SMS)',
    subject: 'Overdue rent',
    body: 'Dear {{tenant_name}}, rent of {{amount}} for unit {{unit_no}} is overdue. Late penalties are accruing daily.',
  },
  {
    event: 'MAINTENANCE_UPDATE',
    channel: 'SMS',
    name: 'Maintenance update (SMS)',
    subject: 'Maintenance update',
    body: 'Dear {{tenant_name}}, your maintenance request for unit {{unit_no}} is now {{status}}.',
  },
];
