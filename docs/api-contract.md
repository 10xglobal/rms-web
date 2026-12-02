# RMS API Contract

This is the contract the frontend calls and the backend (Dasun) implements. The source of truth in code is `frontend/src/lib/api/types.ts`. Keep both in sync.

## Conventions

- Base URL: `NEXT_PUBLIC_API_URL` (default `http://localhost:4000/api`).
- JSON bodies. Auth via `Authorization: Bearer <accessToken>`.
- Money is integer cents (LKR). Field names end with `Cents`. The UI formats as "Rs. 125,000.00".
- Dates and timestamps are ISO 8601 strings. The UI displays them in Asia/Colombo as "02 Dec 2026".
- List endpoints return `Paginated<T>`: `{ items, total, page, pageSize }`. Query params: `page`, `pageSize` (max 500), `search`, `status`.
- Errors: non 2xx with `{ statusCode, message, errors? }`.

## Roles

`SUPER_ADMIN`, `MANAGER`, `ACCOUNTANT`, `MAINTENANCE`, `TENANT`.

## Endpoints implemented in the mock layer so far

| Method | Path                    | Request                                  | Response           |
| ------ | ----------------------- | ---------------------------------------- | ------------------ |
| POST   | /auth/login             | `{ email, password, rememberMe }`        | `LoginResponse`    |
| GET    | /auth/me                | none                                     | `User`             |
| POST   | /auth/forgot-password   | `{ email }`                              | 204                |
| GET    | /dashboard/summary      | none                                     | `DashboardSummary` |
| GET    | /units                  | `ListParams`                             | `Paginated<Unit>`  |
| GET    | /tenants                | `ListParams`                             | `Paginated<Tenant>`|
| GET    | /invoices               | `ListParams`                             | `Paginated<Invoice>`|

## Types

```ts
type Role = "SUPER_ADMIN" | "MANAGER" | "ACCOUNTANT" | "MAINTENANCE" | "TENANT";

interface User { id: string; name: string; email: string; role: Role }
interface LoginRequest { email: string; password: string; rememberMe: boolean }
interface LoginResponse { user: User; accessToken: string }

type UnitStatus = "OCCUPIED" | "VACANT" | "MAINTENANCE" | "RESERVED";
interface Unit { id; code; block; floor: number; bedrooms: number; status: UnitStatus; monthlyRentCents: number }

type TenantStatus = "ACTIVE" | "NOTICE" | "FORMER";
interface Tenant { id; fullName; nationalId; phone; email; unitCode: string | null; status: TenantStatus }

type InvoiceStatus = "DRAFT" | "SENT" | "PARTLY_PAID" | "PAID" | "OVERDUE";
interface Invoice { id; number; tenantName; unitCode; issueDate; dueDate; amountCents; paidCents; status: InvoiceStatus }

interface DashboardSummary {
  occupiedUnits; vacantUnits; totalUnits: number;
  collectedThisMonthCents; outstandingCents: number;
  expiringLeases: number; collectionRatePct: number;
  monthlyCollections: { month: string /* "2026-11" */; billedCents: number; collectedCents: number }[];
  recentActivity: { id; title; description; at: string; tone: "blue"|"green"|"orange"|"red"|"purple"|"teal" }[];
}
```

## Role based access (frontend enforced today, backend must enforce too)

Menu and route visibility is defined in `frontend/src/lib/auth/navigation.ts`. The backend must apply the same rules on every endpoint, since the frontend check is only a convenience.

## Still to define

Leases, payments, receipts, penalties, maintenance, expenses, inventory and inspections, settlements, reports, notifications, users and roles, rates and rules, templates. Each is added here and in `types.ts` when its screen is built.
