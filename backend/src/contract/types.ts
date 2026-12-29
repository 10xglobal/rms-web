// Copy of frontend/src/lib/api/types.ts. Do not edit here: run `pnpm contract:sync`.
/**
 * API contract between the frontend and the NestJS backend.
 *
 * This file is the schema source for docs/api-contract.md. Keep both in sync.
 *
 * Conventions
 * - MONEY is an integer number of cents (LKR), for example Rs. 125,000.00 is 12500000.
 *   Every money field name ends in `Cents`. The database stores NUMERIC(12,2) and the
 *   API converts at the boundary. Floats are never used for money. The UI formats
 *   amounts as "Rs. 125,000.00".
 * - Rates are integer basis points (`...Bps`): 100 bps = 1%, 1000 bps = 10%.
 * - DATES without a time are `IsoDate` ("2026-12-02", a calendar date in Asia/Colombo).
 *   Moments in time are `IsoDateTime` (ISO 8601 with offset). The UI shows "02 Dec 2026".
 * - IDs are opaque strings.
 * - Read models include a few denormalised display fields (`unitNo`, `tenantName`, ...)
 *   so list screens need no extra round trips. The backend may join them.
 */

export type Id = string;
/** "2026-12-02" */
export type IsoDate = string;
/** "2026-12-02T09:30:00+05:30" */
export type IsoDateTime = string;
/** Integer cents. */
export type Cents = number;
/** Integer basis points. */
export type Bps = number;

// ---------------------------------------------------------------------------
// Enums (string unions with runtime lists for filters and validation)
// ---------------------------------------------------------------------------

export const ROLES = ["SUPER_ADMIN", "MANAGER", "ACCOUNTANT", "MAINTENANCE", "TENANT"] as const;
export type Role = (typeof ROLES)[number];

export const USER_STATUSES = ["ACTIVE", "DISABLED"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/**
 * MOVING_OUT: the lease has been terminated and the tenant is still in the unit. Set when the
 * lease is terminated, cleared to VACANT when the deposit settlement is completed.
 */
export const UNIT_STATUSES = ["VACANT", "OCCUPIED", "MOVING_OUT", "MAINTENANCE"] as const;
export type UnitStatus = (typeof UNIT_STATUSES)[number];

export const UNIT_TYPES = ["STUDIO", "ONE_BED", "TWO_BED", "THREE_BED"] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export const TENANT_STATUSES = ["PROSPECT", "ACTIVE", "FORMER"] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

export const ID_TYPES = ["NIC", "PASSPORT"] as const;
export type IdType = (typeof ID_TYPES)[number];

/**
 * DRAFT: created, not yet started. ACTIVE: running. MOVE_OUT: notice given or inspection
 * and settlement in progress. EXPIRED: end date passed, tenant still in the unit.
 * CLOSED: settled and ended.
 */
export const LEASE_STATUSES = ["DRAFT", "ACTIVE", "MOVE_OUT", "EXPIRED", "CLOSED"] as const;
export type LeaseStatus = (typeof LEASE_STATUSES)[number];

export const INVOICE_TYPES = ["RENT", "MAINTENANCE", "PENALTY"] as const;
export type InvoiceType = (typeof INVOICE_TYPES)[number];

export const INVOICE_STATUSES = [
  "DRAFT",
  "SENT",
  "PARTLY_PAID",
  "PAID",
  "OVERDUE",
  "VOID",
] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** DEPOSIT_ADJUSTMENT is created by the system when a settlement is completed, never by staff. */
export const PAYMENT_METHODS = [
  "CASH",
  "BANK_TRANSFER",
  "CHEQUE",
  "CARD",
  "DEPOSIT_ADJUSTMENT",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ["POSTED", "REVERSED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const RECEIPT_STATUSES = ["ISSUED", "REVERSED"] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export const ALLOCATION_TARGETS = ["PENALTY", "INVOICE"] as const;
export type AllocationTarget = (typeof ALLOCATION_TARGETS)[number];

/**
 * CREDIT_APPLIED is an informational row (zero debit and credit) written when account credit is
 * applied to a new invoice. The credit is already inside the running balance.
 */
export const LEDGER_ENTRY_TYPES = [
  "INVOICE",
  "PENALTY",
  "PAYMENT",
  "WAIVER",
  "ADJUSTMENT",
  "REVERSAL",
  "CREDIT_APPLIED",
] as const;
export type LedgerEntryType = (typeof LEDGER_ENTRY_TYPES)[number];

export const PENALTY_STATUSES = ["ACCRUED", "PARTLY_PAID", "PAID", "WAIVED"] as const;
export type PenaltyStatus = (typeof PENALTY_STATUSES)[number];

export const MAINTENANCE_STATUSES = [
  "REQUESTED",
  "APPROVED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
] as const;
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];

export const MAINTENANCE_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type MaintenancePriority = (typeof MAINTENANCE_PRIORITIES)[number];

export const COST_LINE_TYPES = ["LABOUR", "MATERIAL"] as const;
export type CostLineType = (typeof COST_LINE_TYPES)[number];

export const INVENTORY_CATEGORIES = [
  "FURNITURE",
  "APPLIANCE",
  "FIXTURE",
  "KEY",
  "FITTING",
] as const;
export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number];

export const ITEM_CONDITIONS = ["NEW", "GOOD", "FAIR", "POOR", "DAMAGED", "MISSING"] as const;
export type ItemCondition = (typeof ITEM_CONDITIONS)[number];

export const INSPECTION_TYPES = ["MOVE_IN", "MOVE_OUT"] as const;
export type InspectionType = (typeof INSPECTION_TYPES)[number];

export const INSPECTION_STATUSES = ["SCHEDULED", "IN_PROGRESS", "COMPLETED", "SIGNED"] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];

export const SIGNER_TYPES = ["TENANT", "MANAGER"] as const;
export type SignerType = (typeof SIGNER_TYPES)[number];

export const SIGNATURE_SUBJECTS = ["INSPECTION", "SETTLEMENT"] as const;
export type SignatureSubject = (typeof SIGNATURE_SUBJECTS)[number];

export const SETTLEMENT_STATUSES = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "COMPLETED"] as const;
export type SettlementStatus = (typeof SETTLEMENT_STATUSES)[number];

export const NOTIFICATION_CHANNELS = ["EMAIL", "SMS", "WHATSAPP", "IN_APP"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_STATUSES = ["QUEUED", "SENT", "DELIVERED", "FAILED", "READ"] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const NOTIFICATION_EVENTS = [
  "PAYMENT_REMINDER",
  "PAYMENT_DUE_TODAY",
  "OVERDUE_NOTICE",
  "RENT_REVISION_NOTICE",
  "LEASE_EXPIRY_90",
  "LEASE_EXPIRY_60",
  "LEASE_EXPIRY_30",
  "RECEIPT_ISSUED",
  "MONTHLY_STATEMENT",
  "MAINTENANCE_UPDATE",
  "SETTLEMENT_STATEMENT",
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

export const AUDIT_ACTIONS = [
  "LOGIN",
  "LOGOUT",
  "CREATE",
  "UPDATE",
  "DELETE",
  "PAYMENT",
  "WAIVE",
  "VOID",
  "APPROVE",
  "SIGN",
  "SETTLE",
  "REVERSE",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const EXPORT_FORMATS = ["json", "pdf", "xlsx"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

// ---------------------------------------------------------------------------
// Shared shapes
// ---------------------------------------------------------------------------

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Query string shared by every list endpoint. `pageSize` is capped at 500. */
export interface ListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  /** Field name, prefix with "-" for descending, for example "-dueDate". */
  sort?: string;
}

/** Error body returned for every non 2xx response. */
export interface ApiErrorBody {
  statusCode: number;
  /** Stable machine readable code, for example "VALIDATION_FAILED". */
  code?: string;
  message: string;
  /** Field level validation messages keyed by field path. */
  errors?: Record<string, string[]>;
}

/** A stored file. `url` is a signed, time limited URL. */
export interface FileRef {
  id: Id;
  name: string;
  contentType: string;
  sizeBytes: number;
  url: string;
}

export interface EntityRef {
  type: string;
  id: Id;
}

// ---------------------------------------------------------------------------
// Auth, users, roles, audit
// ---------------------------------------------------------------------------

export interface User {
  id: Id;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  status: UserStatus;
  /** Set for TENANT users, links the login to a tenant profile. */
  tenantId: Id | null;
  lastLoginAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}

export interface LoginRequest {
  email: string;
  password: string;
  rememberMe: boolean;
}

export interface LoginResponse {
  user: User;
  accessToken: string;
  /** Seconds until the access token expires. The refresh token is an HTTP-only cookie. */
  expiresIn: number;
}

export interface RefreshResponse {
  accessToken: string;
  expiresIn: number;
}

export interface ForgotPasswordRequest {
  email: string;
}

/** Token from the reset link emailed by POST /auth/forgot-password. Valid for 1 hour, single use. */
export interface ResetPasswordRequest {
  token: string;
  password: string;
}

/** Token from the invite emailed when a user is created. Valid for 7 days, single use. */
export interface SetPasswordRequest {
  token: string;
  password: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

/** What a tenant sees of the property: contact and where to pay. */
export interface PaymentInfo {
  propertyName: string;
  contactPhone: string;
  contactEmail: string;
  bank: BankDetails | null;
}

/** Contact details a tenant may change themselves. Everything else on the profile is staff only. */
export type UpdateMyContactRequest = Partial<Pick<Tenant, "phone" | "email" | "whatsapp">>;

/** Channels a tenant has switched on. In app alerts are always on and not listed. */
export interface NotificationPreferences {
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
}

export interface CreateUserRequest {
  name: string;
  email: string;
  phone?: string | null;
  role: Role;
  tenantId?: Id | null;
}

export type UpdateUserRequest = Partial<Pick<User, "name" | "phone" | "role" | "status">>;

export interface UserFilters extends ListQuery {
  role?: Role;
  status?: UserStatus;
}

/** Fine grained permission keys, "<resource>:<action>". */
export type Permission = string;

/** A role and its permissions. `code` is the `Role` used on users. */
export interface RoleRecord {
  id: Id;
  code: Role;
  name: string;
  description: string;
  permissions: Permission[];
}

export interface UpdateRolePermissionsRequest {
  permissions: Permission[];
}

export interface AuditLog {
  id: Id;
  userId: Id | null;
  userName: string | null;
  action: AuditAction;
  entity: string;
  entityId: Id | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string;
  createdAt: IsoDateTime;
}

export interface AuditLogFilters extends ListQuery {
  userId?: Id;
  action?: AuditAction;
  entity?: string;
  from?: IsoDate;
  to?: IsoDate;
}

// ---------------------------------------------------------------------------
// Property and units
// ---------------------------------------------------------------------------

/** Where tenants pay. Shown on the tenant Pay info screen, there is no online payment. */
export interface BankDetails {
  bankName: string;
  accountName: string;
  accountNumber: string;
  branch: string;
}

export interface Property {
  id: Id;
  name: string;
  address: string;
  city: string;
  district: string;
  contactPhone: string;
  contactEmail: string;
  /** Printed in the header of generated PDFs. Set with POST /properties/{id}/logo. */
  logo: FileRef | null;
  /** Bank account for rent payments, null until set. */
  bank: BankDetails | null;
  totalUnits: number;
}

export type CreatePropertyRequest = Omit<Property, "id" | "totalUnits" | "logo" | "bank"> & {
  bank?: BankDetails | null;
};
export type UpdatePropertyRequest = Partial<CreatePropertyRequest>;

export interface Unit {
  id: Id;
  propertyId: Id;
  /** Display number such as "A-101". Unique within a property. */
  unitNo: string;
  type: UnitType;
  floor: number;
  sizeSqft: number;
  bedrooms: number;
  status: UnitStatus;
  /** Advertised monthly rent for the unit. The lease holds the agreed rent. */
  baseRentCents: Cents;
  currentLeaseId: Id | null;
  currentTenantName: string | null;
}

export type CreateUnitRequest = Pick<
  Unit,
  "propertyId" | "unitNo" | "type" | "floor" | "sizeSqft" | "bedrooms" | "baseRentCents"
>;
export type UpdateUnitRequest = Partial<CreateUnitRequest & Pick<Unit, "status">>;

export interface UnitFilters extends ListQuery {
  propertyId?: Id;
  status?: UnitStatus;
  type?: UnitType;
  floor?: number;
}

// ---------------------------------------------------------------------------
// Tenants
// ---------------------------------------------------------------------------

export interface EmergencyContact {
  name: string;
  phone: string;
  relationship: string;
}

export interface Tenant {
  id: Id;
  fullName: string;
  idType: IdType;
  /** NIC or passport number. */
  idNumber: string;
  phone: string;
  email: string;
  whatsapp: string | null;
  address: string | null;
  emergencyContact: EmergencyContact;
  status: TenantStatus;
  currentUnitNo: string | null;
  createdAt: IsoDateTime;
}

export type CreateTenantRequest = Pick<
  Tenant,
  | "fullName"
  | "idType"
  | "idNumber"
  | "phone"
  | "email"
  | "whatsapp"
  | "address"
  | "emergencyContact"
>;
export type UpdateTenantRequest = Partial<CreateTenantRequest & Pick<Tenant, "status">>;

export interface TenantFilters extends ListQuery {
  status?: TenantStatus;
}

// ---------------------------------------------------------------------------
// Leases and agreements
// ---------------------------------------------------------------------------

export interface Lease {
  id: Id;
  unitId: Id;
  unitNo: string;
  tenantId: Id;
  tenantName: string;
  startDate: IsoDate;
  endDate: IsoDate;
  /** Current rent, updated by each annual revision. */
  monthlyRentCents: Cents;
  /** Rent when the lease started. */
  initialRentCents: Cents;
  depositCents: Cents;
  /** Day of the month rent is due, 1 to 28. */
  dueDay: number;
  status: LeaseStatus;
  /** Next anniversary on which the annual increase applies. */
  nextRevisionDate: IsoDate;
  /** Per lease override of the annual increase, null uses the global default. */
  rentIncreaseBps: Bps | null;
  moveOutDate: IsoDate | null;
  /** Whole days until `endDate`, negative when past. */
  daysToExpiry: number;
  /** True once at least one signed agreement is uploaded. False flags a lease whose upload failed or was skipped. */
  hasAgreement: boolean;
  createdAt: IsoDateTime;
}

export interface CreateLeaseRequest {
  unitId: Id;
  tenantId: Id;
  startDate: IsoDate;
  endDate: IsoDate;
  monthlyRentCents: Cents;
  depositCents: Cents;
  dueDay: number;
  rentIncreaseBps?: Bps | null;
}

export type UpdateLeaseRequest = Partial<
  Pick<CreateLeaseRequest, "endDate" | "dueDay" | "depositCents" | "rentIncreaseBps">
>;

export interface RenewLeaseRequest {
  endDate: IsoDate;
  /** Defaults to the current rent. */
  monthlyRentCents?: Cents;
}

export interface TerminateLeaseRequest {
  moveOutDate: IsoDate;
  reason: string;
}

export interface LeaseFilters extends ListQuery {
  status?: LeaseStatus;
  tenantId?: Id;
  unitId?: Id;
  /** Only leases ending within this many days (for example 30, 60, 90). */
  expiringWithinDays?: number;
}

/** Versioned lease agreement upload. */
export interface AgreementDocument {
  id: Id;
  leaseId: Id;
  version: number;
  file: FileRef;
  notes: string | null;
  uploadedById: Id;
  uploadedByName: string;
  uploadedAt: IsoDateTime;
}

/** What the tenant owes right now on a lease. */
export interface LeaseBalance {
  leaseId: Id;
  rentDueCents: Cents;
  penaltiesDueCents: Cents;
  maintenanceDueCents: Cents;
  /** rent + penalties + maintenance */
  totalOutstandingCents: Cents;
  /** Overpayments not yet allocated. */
  creditCents: Cents;
  /** Ledger balance, positive means the tenant owes money. */
  ledgerBalanceCents: Cents;
  overdueInvoiceCount: number;
}

/**
 * One thing a payment can be applied to: an unpaid penalty or an unpaid invoice with a
 * balance. Sorted in the order AUTO allocation uses (penalties, rent, maintenance, then oldest
 * first). Void invoices and waived or paid penalties are never listed.
 */
export interface OutstandingCharge {
  kind: "PENALTY" | "RENT" | "MAINTENANCE";
  targetType: AllocationTarget;
  /** Set when targetType is INVOICE. */
  invoiceId: Id | null;
  /** Set when targetType is PENALTY. */
  penaltyId: Id | null;
  /** For example "Rent 2026-11" or "Penalty INV-2026-000123 2026-11-14". */
  label: string;
  /** Due date for invoices, accrual date for penalties. */
  date: IsoDate;
  outstandingCents: Cents;
}

export interface RentRevision {
  id: Id;
  leaseId: Id;
  unitNo: string;
  tenantName: string;
  effectiveDate: IsoDate;
  oldRentCents: Cents;
  newRentCents: Cents;
  rateBps: Bps;
  noticeDocument: FileRef | null;
  noticeSentAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}

/** Admin override: apply a revision with a custom rate or date. */
export interface CreateRentRevisionRequest {
  effectiveDate: IsoDate;
  rateBps: Bps;
}

export interface RentRevisionFilters extends ListQuery {
  leaseId?: Id;
  from?: IsoDate;
  to?: IsoDate;
}

// ---------------------------------------------------------------------------
// Billing: invoices, payments, receipts, ledger, penalties
// ---------------------------------------------------------------------------

export interface Invoice {
  id: Id;
  /** Sequential human number, for example "INV-2026-000123". */
  number: string;
  leaseId: Id;
  tenantId: Id;
  tenantName: string;
  unitNo: string;
  type: InvoiceType;
  /** Billing month "2026-12" for rent invoices. */
  period: string | null;
  description: string;
  amountCents: Cents;
  /** Sum of allocations against this invoice. */
  paidCents: Cents;
  balanceCents: Cents;
  issueDate: IsoDate;
  dueDate: IsoDate;
  status: InvoiceStatus;
  sentAt: IsoDateTime | null;
  maintenanceJobId: Id | null;
}

/**
 * One billed line on an invoice. Maintenance invoices carry one line per job cost line (labour
 * and material) so the tenant sees what they pay for. Other invoice types return an empty list
 * and the amount is the single charge described by `description`.
 */
export interface InvoiceLineItem {
  id: Id;
  type: CostLineType;
  description: string;
  quantity: number;
  unitCostCents: Cents;
  /** Rounded quantity x unitCostCents. The lines add up to `Invoice.amountCents`. */
  totalCents: Cents;
}

export interface InvoiceDetail extends Invoice {
  allocations: PaymentAllocation[];
  penalties: Penalty[];
  /** Snapshot of the job cost lines at invoicing time. Empty unless type is MAINTENANCE. */
  lineItems: InvoiceLineItem[];
  /** Account credit applied automatically when the invoice was created, 0 when none. */
  creditAppliedCents: Cents;
}

export interface CreateInvoiceRequest {
  leaseId: Id;
  type: InvoiceType;
  description: string;
  amountCents: Cents;
  issueDate: IsoDate;
  dueDate: IsoDate;
  period?: string | null;
}

export interface VoidInvoiceRequest {
  reason: string;
}

export interface GenerateInvoicesRequest {
  /** "2026-12". Idempotent: re-running never creates duplicates. */
  period: string;
}

export interface GenerateInvoicesResponse {
  period: string;
  created: number;
  skipped: number;
}

export interface InvoiceFilters extends ListQuery {
  status?: InvoiceStatus;
  type?: InvoiceType;
  leaseId?: Id;
  tenantId?: Id;
  unitId?: Id;
  period?: string;
  dueFrom?: IsoDate;
  dueTo?: IsoDate;
}

export interface Payment {
  id: Id;
  leaseId: Id;
  tenantId: Id;
  tenantName: string;
  unitNo: string;
  amountCents: Cents;
  method: PaymentMethod;
  reference: string | null;
  paidAt: IsoDateTime;
  recordedById: Id;
  recordedByName: string;
  receiptId: Id | null;
  allocatedCents: Cents;
  /** Amount left as account credit after allocation. Credit applied later reduces it. */
  unallocatedCents: Cents;
  status: PaymentStatus;
  reversedAt: IsoDateTime | null;
  reversedById: Id | null;
  reversedByName: string | null;
  reverseReason: string | null;
  reverseReasonType: ReversalReasonType | null;
}

export interface PaymentAllocation {
  id: Id;
  paymentId: Id;
  targetType: AllocationTarget;
  invoiceId: Id | null;
  penaltyId: Id | null;
  /** For example "Rent 2026-11" or "Penalty 14 Nov 2026". */
  targetLabel: string;
  amountCents: Cents;
  /** True when this is earlier account credit applied automatically to a new invoice. */
  creditApplied: boolean;
}

export interface PaymentDetail extends Payment {
  allocations: PaymentAllocation[];
}

export interface ManualAllocation {
  targetType: AllocationTarget;
  invoiceId?: Id;
  penaltyId?: Id;
  amountCents: Cents;
}

export interface CreatePaymentRequest {
  leaseId: Id;
  amountCents: Cents;
  method: PaymentMethod;
  reference?: string | null;
  /** Defaults to now. */
  paidAt?: IsoDateTime;
  /**
   * AUTO applies oldest first: penalties, then rent, then maintenance.
   * MANUAL uses `allocations`, which must not exceed `amountCents`.
   */
  allocationMode: "AUTO" | "MANUAL";
  allocations?: ManualAllocation[];
}

/**
 * Why a payment is reversed. CHEQUE_BOUNCED backfills the late penalties for the days the invoice
 * looked paid, the other types do not.
 */
export const REVERSAL_REASON_TYPES = ["MISTAKE", "CHEQUE_BOUNCED", "OTHER"] as const;
export type ReversalReasonType = (typeof REVERSAL_REASON_TYPES)[number];

/** Reverses a payment. SUPER_ADMIN and ACCOUNTANT only. The reason is stored in the audit log. */
export interface ReversePaymentRequest {
  reasonType: ReversalReasonType;
  /** Free text, at least 5 characters. */
  reason: string;
}

export interface CreatePaymentResponse {
  payment: PaymentDetail;
  receipt: Receipt;
}

export interface PaymentFilters extends ListQuery {
  leaseId?: Id;
  tenantId?: Id;
  method?: PaymentMethod;
  from?: IsoDate;
  to?: IsoDate;
}

export interface Receipt {
  id: Id;
  /** For example "RCT-2026-000045". */
  number: string;
  paymentId: Id;
  leaseId: Id;
  tenantName: string;
  unitNo: string;
  amountCents: Cents;
  method: PaymentMethod;
  issuedAt: IsoDateTime;
  /** REVERSED once the payment has been reversed. The number is never reused. */
  status: ReceiptStatus;
}

export interface ReceiptFilters extends ListQuery {
  leaseId?: Id;
  tenantId?: Id;
  from?: IsoDate;
  to?: IsoDate;
}

/** Append only. Corrections are made with reversing entries, never edits. */
export interface LedgerEntry {
  id: Id;
  leaseId: Id;
  type: LedgerEntryType;
  debitCents: Cents;
  creditCents: Cents;
  /** Running balance after this entry, positive means the tenant owes money. */
  balanceAfterCents: Cents;
  description: string;
  sourceRef: EntityRef;
  createdAt: IsoDateTime;
}

export interface LedgerFilters extends ListQuery {
  from?: IsoDate;
  to?: IsoDate;
}

export interface Penalty {
  id: Id;
  leaseId: Id;
  tenantName: string;
  unitNo: string;
  invoiceId: Id;
  invoiceNumber: string;
  /** The day the penalty was charged. */
  date: IsoDate;
  /** Unpaid invoice balance the penalty was calculated on. */
  overdueBaseCents: Cents;
  rateBps: Bps;
  amountCents: Cents;
  paidCents: Cents;
  status: PenaltyStatus;
  waivedById: Id | null;
  waiveReason: string | null;
  waivedAt: IsoDateTime | null;
}

export interface WaivePenaltyRequest {
  reason: string;
}

export interface PenaltyFilters extends ListQuery {
  leaseId?: Id;
  tenantId?: Id;
  invoiceId?: Id;
  status?: PenaltyStatus;
  from?: IsoDate;
  to?: IsoDate;
}

/** Global billing and penalty rules, editable by Super Admin. */
export interface BillingSettings {
  /** Day of month the worker generates the next period's invoices. */
  billingDay: number;
  /** Daily penalty on the overdue balance, 100 = 1%. */
  penaltyRateBps: Bps;
  /** Days after the due date before penalties start. Default 5: the first penalty is day 6. */
  penaltyGraceDays: number;
  /** Maximum total penalty per invoice as a percentage of the invoice amount. Default 30. */
  penaltyCapPct: number | null;
  /** Annual rent increase on the lease anniversary, 1000 = 10%. */
  rentIncreaseBps: Bps;
}

export type UpdateBillingSettingsRequest = BillingSettings;

/** When the daily job sends payment reminders, overdue notices and lease expiry alerts. */
export interface ReminderSchedule {
  /** Days before the due date to send the first reminder, 0 turns the early reminder off. */
  daysBeforeDue: number;
  /** Send a reminder on the due date itself. */
  onDueDate: boolean;
  /** Repeat the overdue notice every N days after the first one. 0 sends it once. */
  overdueEveryDays: number;
  /** Lease expiry alerts, one switch per milestone. */
  expiry90: boolean;
  expiry60: boolean;
  expiry30: boolean;
}

export type UpdateReminderScheduleRequest = ReminderSchedule;

// ---------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------

export interface CostLine {
  id: Id;
  jobId: Id;
  type: CostLineType;
  description: string;
  quantity: number;
  unitCostCents: Cents;
  /** quantity x unitCostCents */
  totalCents: Cents;
}

export interface MaintenanceJob {
  id: Id;
  /** For example "MJ-2026-0042". */
  number: string;
  unitId: Id;
  unitNo: string;
  leaseId: Id | null;
  tenantName: string | null;
  title: string;
  description: string;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  chargeableToTenant: boolean;
  assignedToId: Id | null;
  assignedToName: string | null;
  requestedById: Id | null;
  /** Sum of cost lines. */
  totalCostCents: Cents;
  /** Maintenance invoice, when one has been generated. */
  invoiceId: Id | null;
  reportedAt: IsoDateTime;
  completedAt: IsoDateTime | null;
}

export interface MaintenanceJobDetail extends MaintenanceJob {
  costLines: CostLine[];
  /** Photos of the problem and the finished work, oldest first. */
  photos: FileRef[];
}

/** A user who can be assigned a maintenance job. */
export interface MaintenanceStaff {
  id: Id;
  name: string;
}

export interface CreateMaintenanceJobRequest {
  unitId: Id;
  title: string;
  description: string;
  priority: MaintenancePriority;
  chargeableToTenant?: boolean;
  assignedToId?: Id | null;
}

export type UpdateMaintenanceJobRequest = Partial<
  Pick<
    MaintenanceJob,
    "title" | "description" | "priority" | "status" | "chargeableToTenant" | "assignedToId"
  >
>;

export interface CreateCostLineRequest {
  type: CostLineType;
  description: string;
  quantity: number;
  unitCostCents: Cents;
}

export interface MaintenanceFilters extends ListQuery {
  status?: MaintenanceStatus;
  priority?: MaintenancePriority;
  unitId?: Id;
  assignedToId?: Id;
  chargeableToTenant?: boolean;
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export interface ExpenseCategory {
  id: Id;
  name: string;
  /** Posted automatically on the 1st of each month when true. */
  recurringDefault: boolean;
}

export type CreateExpenseCategoryRequest = Omit<ExpenseCategory, "id">;
export type UpdateExpenseCategoryRequest = Partial<CreateExpenseCategoryRequest>;

export interface Expense {
  id: Id;
  categoryId: Id;
  categoryName: string;
  amountCents: Cents;
  date: IsoDate;
  vendor: string;
  description: string;
  recurring: boolean;
  receiptFile: FileRef | null;
  createdById: Id;
}

export interface CreateExpenseRequest {
  categoryId: Id;
  amountCents: Cents;
  date: IsoDate;
  vendor: string;
  description: string;
  recurring: boolean;
}

export type UpdateExpenseRequest = Partial<CreateExpenseRequest>;

export interface ExpenseFilters extends ListQuery {
  categoryId?: Id;
  recurring?: boolean;
  from?: IsoDate;
  to?: IsoDate;
}

// ---------------------------------------------------------------------------
// Inventory, inspections, signatures, settlements
// ---------------------------------------------------------------------------

export interface InventoryItem {
  id: Id;
  unitId: Id;
  unitNo: string;
  category: InventoryCategory;
  name: string;
  quantity: number;
  condition: ItemCondition;
  remarks: string | null;
  replacementCostCents: Cents;
  /** Reference photos of the item, oldest first. Added with `POST /inventory-items/{id}/photos`. */
  photos: FileRef[];
}

export type CreateInventoryItemRequest = Omit<InventoryItem, "id" | "unitNo" | "photos">;
export type UpdateInventoryItemRequest = Partial<Omit<CreateInventoryItemRequest, "unitId">>;

export interface InventoryFilters extends ListQuery {
  unitId?: Id;
  category?: InventoryCategory;
  condition?: ItemCondition;
}

export interface InspectionLine {
  id: Id;
  inspectionId: Id;
  itemId: Id;
  itemName: string;
  category: InventoryCategory;
  /** Quantity expected according to the unit inventory. */
  quantityExpected: number;
  quantityFound: number;
  condition: ItemCondition;
  photos: FileRef[];
  remarks: string | null;
  /** Amount charged to the tenant for damage or missing quantity. */
  deductionCents: Cents;
  /** Replacement cost of one unit of the item, the basis of the suggested deduction. */
  replacementCostCents: Cents;
}

export interface Inspection {
  id: Id;
  leaseId: Id;
  unitId: Id;
  unitNo: string;
  tenantName: string;
  type: InspectionType;
  date: IsoDate;
  inspectorId: Id;
  inspectorName: string;
  status: InspectionStatus;
  notes: string | null;
  /** Sum of line deductions (move out only). */
  totalDeductionCents: Cents;
}

export interface Signature {
  id: Id;
  subjectType: SignatureSubject;
  subjectId: Id;
  signerType: SignerType;
  signerName: string;
  /** PNG image of the drawn signature. */
  image: FileRef;
  signedAt: IsoDateTime;
  ip: string;
}

export interface InspectionDetail extends Inspection {
  lines: InspectionLine[];
  signatures: Signature[];
}

export interface CreateInspectionRequest {
  leaseId: Id;
  type: InspectionType;
  date: IsoDate;
  inspectorId?: Id;
  notes?: string | null;
}

export interface UpdateInspectionLineRequest {
  quantityFound?: number;
  condition?: ItemCondition;
  remarks?: string | null;
  deductionCents?: Cents;
}

export interface CreateSignatureRequest {
  signerType: SignerType;
  signerName: string;
  /** PNG data URL from the signature pad. */
  imageDataUrl: string;
}

export interface InspectionFilters extends ListQuery {
  leaseId?: Id;
  unitId?: Id;
  type?: InspectionType;
  status?: InspectionStatus;
}

export type ComparisonChange = "UNCHANGED" | "WORSE" | "DAMAGED" | "MISSING" | "BETTER";

export interface InspectionComparisonLine {
  itemId: Id;
  itemName: string;
  category: InventoryCategory;
  moveInQuantity: number;
  moveInCondition: ItemCondition;
  moveOutQuantity: number;
  moveOutCondition: ItemCondition;
  change: ComparisonChange;
  replacementCostCents: Cents;
  /** Deduction suggested by the rules, staff may override on the line. */
  suggestedDeductionCents: Cents;
  appliedDeductionCents: Cents;
}

export interface InspectionComparison {
  leaseId: Id;
  moveInInspectionId: Id | null;
  moveOutInspectionId: Id;
  lines: InspectionComparisonLine[];
  totalSuggestedCents: Cents;
  totalAppliedCents: Cents;
}

export interface DepositSettlement {
  id: Id;
  leaseId: Id;
  unitNo: string;
  tenantName: string;
  depositCents: Cents;
  outstandingRentCents: Cents;
  penaltiesCents: Cents;
  maintenanceCents: Cents;
  damagesCents: Cents;
  /**
   * deposit - outstandingRent - penalties - maintenance - damages.
   * Negative means the tenant owes a balance (a balance due notice, not a refund).
   */
  refundCents: Cents;
  status: SettlementStatus;
  moveOutInspectionId: Id | null;
  approvedById: Id | null;
  approvedByName: string | null;
  approvedAt: IsoDateTime | null;
  completedAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}

export interface SettlementDetail extends DepositSettlement {
  signatures: Signature[];
}

export interface SettlementFilters extends ListQuery {
  status?: SettlementStatus;
  leaseId?: Id;
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export interface Notification {
  id: Id;
  channel: NotificationChannel;
  event: NotificationEvent;
  /** Recipient tenant, when the message is for a tenant. */
  tenantId: Id | null;
  /** Recipient staff user for in app messages. */
  userId: Id | null;
  recipient: string;
  subject: string;
  body: string;
  status: NotificationStatus;
  failureReason: string | null;
  relatedRef: EntityRef | null;
  createdAt: IsoDateTime;
  sentAt: IsoDateTime | null;
  readAt: IsoDateTime | null;
}

export interface NotificationFilters extends ListQuery {
  channel?: NotificationChannel;
  status?: NotificationStatus;
  event?: NotificationEvent;
  tenantId?: Id;
  unreadOnly?: boolean;
  /** Staff only: true returns just the in app notifications addressed to the caller. */
  mine?: boolean;
}

export interface SendNotificationRequest {
  tenantId: Id;
  channel: NotificationChannel;
  event: NotificationEvent;
  /** Optional override of the template body. */
  body?: string;
}

export interface NotificationTemplate {
  id: Id;
  event: NotificationEvent;
  channel: NotificationChannel;
  name: string;
  subject: string;
  /** Mustache style placeholders such as {{tenant_name}} and {{amount}}. */
  body: string;
  active: boolean;
  /** Placeholders that may be used in this template. */
  variables: string[];
  updatedAt: IsoDateTime;
}

export type UpdateNotificationTemplateRequest = Partial<
  Pick<NotificationTemplate, "subject" | "body" | "active">
>;

export interface TemplatePreview {
  subject: string;
  body: string;
}

// ---------------------------------------------------------------------------
// Dashboard and reports
// ---------------------------------------------------------------------------

export type ActivityTone = "blue" | "green" | "orange" | "red" | "purple" | "teal";

export interface ActivityItem {
  id: Id;
  title: string;
  description: string;
  at: IsoDateTime;
  tone: ActivityTone;
}

export interface MonthlyCollection {
  /** "2026-11" */
  month: string;
  billedCents: Cents;
  collectedCents: Cents;
}

export interface ExpiringLease {
  leaseId: Id;
  unitNo: string;
  tenantName: string;
  endDate: IsoDate;
  daysToExpiry: number;
}

export interface MonthlyIncomeExpense {
  /** "2026-11" */
  month: string;
  /** Cash received in the month (rent, maintenance and penalties). */
  incomeCents: Cents;
  expensesCents: Cents;
}

export interface OverdueTenant {
  leaseId: Id;
  tenantId: Id;
  tenantName: string;
  unitNo: string;
  /** Unpaid balance on overdue invoices plus unpaid penalties. */
  overdueCents: Cents;
  overdueInvoiceCount: number;
  /** Due date of the oldest unpaid overdue invoice. */
  oldestDueDate: IsoDate;
  daysOverdue: number;
}

/** Query for GET /dashboard/summary. Both are months, "YYYY-MM", inclusive. */
export interface DashboardQuery {
  /** Default: 11 months before `to`. */
  from?: string;
  /** Default: the current month. */
  to?: string;
}

export interface DashboardSummary {
  asOf: IsoDateTime;
  /** The month window the charts and the recent payments list cover. */
  range: { from: string; to: string };
  units: {
    total: number;
    occupied: number;
    vacant: number;
    maintenance: number;
    occupancyPct: number;
  };
  /** Current calendar month. */
  collections: {
    month: string;
    billedCents: Cents;
    collectedCents: Cents;
    collectionRatePct: number;
  };
  outstanding: {
    totalCents: Cents;
    overdueCents: Cents;
    /** Unpaid penalties across live leases. */
    penaltiesCents: Cents;
    /** Penalties charged during the current month. */
    penaltiesThisMonthCents: Cents;
    overdueInvoiceCount: number;
  };
  expiringLeases: {
    within30: number;
    within60: number;
    within90: number;
    /** Soonest first, at most 10. */
    upcoming: ExpiringLease[];
  };
  openMaintenanceJobs: number;
  /** Open jobs, urgent first then oldest first, at most 5. */
  openMaintenance: MaintenanceJob[];
  /** One row per month in `range`, oldest first. */
  monthlyCollections: MonthlyCollection[];
  /** One row per month in `range`, oldest first. */
  monthlyIncomeExpense: MonthlyIncomeExpense[];
  /** Largest overdue balances first, at most 5. */
  topOverdueTenants: OverdueTenant[];
  /** Newest first, at most 5, paid within `range`. */
  recentPayments: Payment[];
  recentActivity: ActivityItem[];
}

export interface TenantStatementReport {
  lease: Lease;
  tenant: Tenant;
  from: IsoDate;
  to: IsoDate;
  openingBalanceCents: Cents;
  totalChargesCents: Cents;
  totalPaymentsCents: Cents;
  closingBalanceCents: Cents;
  entries: LedgerEntry[];
}

export interface IncomeExpenseReport {
  month: string;
  income: {
    rentCents: Cents;
    maintenanceCents: Cents;
    penaltiesCents: Cents;
    totalCents: Cents;
  };
  expensesByCategory: { categoryId: Id; categoryName: string; amountCents: Cents }[];
  totalExpensesCents: Cents;
  netCents: Cents;
}

export interface ProfitLossMonth {
  month: string;
  incomeCents: Cents;
  expensesCents: Cents;
  netCents: Cents;
}

export interface ProfitLossReport {
  year: number;
  months: ProfitLossMonth[];
  totalIncomeCents: Cents;
  totalExpensesCents: Cents;
  netProfitCents: Cents;
  expensesByCategory: { categoryId: Id; categoryName: string; amountCents: Cents }[];
}

export interface ArrearsRow {
  leaseId: Id;
  tenantName: string;
  unitNo: string;
  currentCents: Cents;
  days1to30Cents: Cents;
  days31to60Cents: Cents;
  days61PlusCents: Cents;
  penaltiesCents: Cents;
  totalCents: Cents;
}

export interface ArrearsReport {
  asOf: IsoDate;
  rows: ArrearsRow[];
  totalCents: Cents;
}

export interface OccupancyBlockRow {
  /** Building block, the part of the unit number before the dash ("A" for "A-101"). */
  block: string;
  totalUnits: number;
  occupiedUnits: number;
  vacantUnits: number;
  maintenanceUnits: number;
  /** Whole percent of units that are occupied. */
  occupancyPct: number;
}

export interface OccupancyVacantUnit {
  unitId: Id;
  unitNo: string;
  type: UnitType;
  floor: number;
  status: Extract<UnitStatus, "VACANT" | "MAINTENANCE">;
  baseRentCents: Cents;
}

export interface OccupancyTrendPoint {
  /** "2026-11" */
  month: string;
  occupiedUnits: number;
  occupancyPct: number;
}

export interface OccupancyReport {
  asOf: IsoDate;
  totalUnits: number;
  occupiedUnits: number;
  vacantUnits: number;
  maintenanceUnits: number;
  occupancyPct: number;
  /** Advertised monthly rent of the units that are vacant or under maintenance. */
  potentialRentLostCents: Cents;
  byBlock: OccupancyBlockRow[];
  /** Units that are not let, vacant first. */
  vacant: OccupancyVacantUnit[];
  /** The last 12 months, oldest first. */
  trend: OccupancyTrendPoint[];
}

/** Report endpoints return JSON by default. `format=pdf` or `xlsx` returns the file. */
export interface ReportQuery {
  format?: ExportFormat;
}

export interface TenantStatementQuery extends ReportQuery {
  leaseId: Id;
  from?: IsoDate;
  to?: IsoDate;
}

export interface IncomeExpenseQuery extends ReportQuery {
  /** "2026-11" */
  month: string;
}

export interface ProfitLossQuery extends ReportQuery {
  year: number;
}
