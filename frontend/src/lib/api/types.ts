/**
 * API contract between the frontend and the NestJS backend.
 *
 * Keep this file and docs/api-contract.md in sync. Conventions:
 * - Money is always integer cents (LKR). Fields end with `Cents`.
 * - Dates and timestamps are ISO 8601 strings. Display is Asia/Colombo.
 * - List endpoints return `Paginated<T>`.
 */

export const ROLES = ["SUPER_ADMIN", "MANAGER", "ACCOUNTANT", "MAINTENANCE", "TENANT"] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface LoginRequest {
  email: string;
  password: string;
  rememberMe: boolean;
}

export interface LoginResponse {
  user: User;
  accessToken: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
}

/** Error body returned by the backend for any non 2xx response. */
export interface ApiErrorBody {
  statusCode: number;
  message: string;
  errors?: Record<string, string[]>;
}

export type UnitStatus = "OCCUPIED" | "VACANT" | "MAINTENANCE" | "RESERVED";

export interface Unit {
  id: string;
  code: string;
  block: string;
  floor: number;
  bedrooms: number;
  status: UnitStatus;
  monthlyRentCents: number;
}

export type TenantStatus = "ACTIVE" | "NOTICE" | "FORMER";

export interface Tenant {
  id: string;
  fullName: string;
  nationalId: string;
  phone: string;
  email: string;
  unitCode: string | null;
  status: TenantStatus;
}

export type InvoiceStatus = "DRAFT" | "SENT" | "PARTLY_PAID" | "PAID" | "OVERDUE";

export interface Invoice {
  id: string;
  number: string;
  tenantName: string;
  unitCode: string;
  issueDate: string;
  dueDate: string;
  amountCents: number;
  paidCents: number;
  status: InvoiceStatus;
}

export type ActivityTone = "blue" | "green" | "orange" | "red" | "purple" | "teal";

export interface ActivityItem {
  id: string;
  title: string;
  description: string;
  at: string;
  tone: ActivityTone;
}

export interface MonthlyCollection {
  /** "2026-11" */
  month: string;
  billedCents: number;
  collectedCents: number;
}

export interface DashboardSummary {
  occupiedUnits: number;
  vacantUnits: number;
  totalUnits: number;
  collectedThisMonthCents: number;
  outstandingCents: number;
  expiringLeases: number;
  collectionRatePct: number;
  monthlyCollections: MonthlyCollection[];
  recentActivity: ActivityItem[];
}
