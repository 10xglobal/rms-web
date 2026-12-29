# RMS Backend Handover

For: Dasun (backend owner). From: Dunith (frontend owner). Date: 04 Dec 2026.

The frontend is complete and runs against an in-browser mock of the API. This document is everything you need to build the real backend in `/backend` so the frontend can switch over with no UI changes: NestJS, PostgreSQL 16, Prisma, BullMQ and Redis, as approved in `docs/RMS_Technical_Proposal.docx`.

**Order of authority when sources disagree:** `frontend/src/lib/api/types.ts` first, then `docs/api-contract.md`, then this document, then the mock code (`frontend/src/mocks`). The mock is the reference implementation of every business rule. Where it has a known gap, this document says so and says what to do instead.

## Contents

1. [Start here](#1-start-here)
2. [Contract foundations](#2-contract-foundations)
3. [API endpoints by module](#3-api-endpoints-by-module)
4. [Business rules](#4-business-rules)
5. [Scheduled jobs](#5-scheduled-jobs)
6. [Files, PDFs and exports](#6-files-pdfs-and-exports)
7. [Notifications](#7-notifications)
8. [Suggested Prisma schema outline](#8-suggested-prisma-schema-outline)
9. [Seed data spec](#9-seed-data-spec)
10. [Decisions still needed](#10-decisions-still-needed)
11. [Endpoint checklist](#11-endpoint-checklist)
12. [Integration plan and testing](#12-integration-plan-and-testing)
13. [Backend Quick Start prompt](#13-backend-quick-start-prompt)
14. [Appendix: where each backend-notes entry is handled](#appendix-where-each-backend-notes-entry-is-handled)

---

## 1. Start here

### 1.1 What is done and what you own

| Area | Status | Owner |
| ---- | ------ | ----- |
| Frontend (`/frontend`): Next.js 15 mobile-first PWA, every role, all screens | Done | Dunith |
| Typed API layer (`frontend/src/lib/api`): one service file per module, `types.ts` is the contract | Done | Dunith |
| Mock backend (`frontend/src/mocks`): MSW handlers for all 125 endpoints, business rules engine, 12 month seed, unit tests | Done | Dunith |
| Contract docs: `docs/api-contract.md`, `docs/backend-notes.md` | Done, kept in sync by a test | Dunith |
| Backend (`/backend`): API, database, jobs, documents, notifications, seed, deployment | Not started (placeholder README only) | Dasun |

You own everything in `/backend`: the API (all 125 endpoints in section 3), PostgreSQL schema and migrations, the BullMQ worker and scheduled jobs, PDF and `.xlsx` generation, the notification service, file storage, the seed script, OpenAPI docs, tests, Docker Compose for local dev and the deployment runbooks listed in the proposal (section 15).

You do not edit `/frontend`. If the contract must change, see 1.4.

### 1.2 Repository layout

```
rms-web/
  CLAUDE.md               project rules (read it, they apply to the backend too)
  docs/
    RMS_Requirements.pdf  client requirements
    RMS_Technical_Proposal.docx   approved architecture and scope
    api-contract.md       endpoint tables, rules, mock limitations
    backend-notes.md      dated log of contract changes
    BACKEND_HANDOVER.md   this file
    design-brief.md       UI only, ignore
  frontend/               Next.js (Dunith)
    src/lib/api/types.ts  THE contract (1400 lines of types)
    src/lib/api/services  one file per module, one method per endpoint
    src/mocks             MSW handlers, domain engine, seed, tests (your reference implementation)
    e2e                   Playwright smoke tests
  backend/                NestJS (you)
```

Suggested layout inside `/backend` (from proposal section 4.2): `src/auth, users, properties, tenants, leases, billing, rent-revision, penalties, notifications, maintenance, expenses, inventory, settlements, reports, dashboard, jobs, common` (audit log, file storage, PDF, money utils). Add `prisma/` for schema, migrations and seed.

### 1.3 Branches, commits and the CLAUDE.md rules

Observed workflow so far: one feature branch per module (`feature/fe-billing`, `feature/fe-maintenance-expenses`, `chore/fe-quality-pass`), a pull request into `develop` that is squash merged with the PR number in the title (`feat(frontend): add billing, payments, receipts and penalties (#7)`), and a pull request from `develop` into `main` at the end of each milestone (merge commit). Use the same flow for the backend:

| Item | Convention |
| ---- | ---------- |
| Branches | `feature/be-<module>` (for example `feature/be-auth`, `feature/be-billing`), `chore/be-<topic>`, `docs/<topic>` |
| Pull requests | Into `develop`, one module or slice at a time, squash merge |
| Commit messages | Conventional Commits in plain English, short and specific: `feat(backend): add invoice generation job`, `fix(backend): round penalties half up`, `test(backend): cover allocation order` |
| Types | `feat`, `fix`, `chore`, `refactor`, `docs`, `style`, `test` |

Rules from `CLAUDE.md` that apply to you:

| Rule | What it means for the backend |
| ---- | ----------------------------- |
| No em dash character anywhere | Not in code, comments, error messages, template text, docs or commit messages. Use commas, periods, colons or parentheses. Add a lint check like `frontend/scripts/check-no-em-dash.mjs` |
| No AI or Claude attribution | No "Generated with", "Co-Authored-By" or similar in code, comments, docs, commits or PR descriptions |
| TypeScript strict mode, no `any` | Justify any exception in a comment |
| Money is integer cents or a decimal library, never raw float math | See 2.1. Currency is LKR, formatted "Rs. 125,000.00" in documents and messages |
| Timezone Asia/Colombo, dates displayed "02 Dec 2026" | See 2.2. Applies to PDFs, emails and SMS text too |
| Keep `types.ts` and `docs/api-contract.md` in sync, log changes in `docs/backend-notes.md` | See 1.4 |
| Never touch the other app's folder | You do not edit `/frontend` |

### 1.4 How contract changes work

`types.ts` is the contract and the frontend compiles against it. If you find something that must change (a missing field, a better shape, a new endpoint):

1. Open a small pull request that changes `frontend/src/lib/api/types.ts`, `docs/api-contract.md` and appends a dated entry to `docs/backend-notes.md` (format is at the top of that file). Dunith updates the service, mock and screens in the same pull request or straight after.
2. `frontend/src/mocks/__tests__/contract.test.ts` fails when an endpoint exists in the mock but not in `api-contract.md` (or the reverse), so the three stay honest.
3. Never silently change a response shape on the backend only.

### 1.5 Run the frontend against a real backend

The backend listens on port **4000** (the frontend default). The client appends `/api/v1` itself, so `NEXT_PUBLIC_API_URL` is the origin only.

```bash
cd frontend
cp .env.example .env.local
```

`.env.local`:

```
NEXT_PUBLIC_USE_MOCKS=false
NEXT_PUBLIC_API_URL=http://localhost:4000
```

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

| Variable | Value | Effect |
| -------- | ----- | ------ |
| `NEXT_PUBLIC_USE_MOCKS` | `false` | The MSW code is not bundled, every request goes to the backend with `credentials: "include"`. Any other value (default `true`) uses the in-browser mock |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | Backend origin, no `/api/v1`, no trailing slash needed |

Gotchas, each of which will cost you an hour if missed:

- Both variables are inlined at build time. Restart `pnpm dev` (or rebuild) after changing them.
- If you ever ran the app in mock mode, the browser still has the MSW service worker registered at `/sw.js` and it will keep answering requests with mock data. Unregister it in DevTools (Application, Service Workers) or clear site data for `localhost:3000` before testing the real backend.
- CORS must allow the exact frontend origin with `credentials: true` (no `*`), allow the `Authorization` and `Content-Type` headers, and expose `Content-Disposition` (the client reads the download filename from it, otherwise every download is named "download").
- `FileRef.url` is used directly as `<img src>` and `<a href>`, so it must be an absolute URL on the backend origin (for example `http://localhost:4000/api/v1/files/<id>?exp=...&sig=...`). The mock returns relative URLs, the real backend must not.
- The refresh cookie is `HttpOnly`. With the frontend on `localhost:3000` and the API on `localhost:4000` the two are same site, so `SameSite=Lax` works. If production uses two different registrable domains you need `SameSite=None; Secure`. See 2.4.
- Every demo login gets the seed password from `SEED_PASSWORD` (backend/.env, shared privately). The Playwright helper types `E2E_PASSWORD`. See section 9.

Backend environment variables to plan for:

| Variable | Example | Purpose |
| -------- | ------- | ------- |
| `PORT` | `4000` | API port |
| `DATABASE_URL` | `postgresql://rms:rms@localhost:5432/rms` | Prisma |
| `REDIS_URL` | `redis://localhost:6379` | BullMQ, rate limiting |
| `TZ` | `Asia/Colombo` | Process timezone, also pass `tz` to every cron job |
| `FRONTEND_ORIGIN` | `http://localhost:3000` | CORS allow list, links in emails |
| `PUBLIC_API_URL` | `http://localhost:4000` | Used to build absolute file URLs |
| `JWT_ACCESS_SECRET`, `JWT_ACCESS_TTL_SECONDS` | `...`, `900` | Access token |
| `REFRESH_TTL_DAYS`, `REFRESH_TTL_REMEMBER_DAYS` | `1`, `30` | Refresh token lifetimes (see 2.4) |
| `FILE_URL_SECRET`, `FILE_URL_TTL_SECONDS` | `...`, `900` | Signed file URLs |
| `STORAGE_DRIVER`, `S3_*` | `s3` or `local` | S3 or R2 in prod, MinIO or local disk in dev |
| `EMAIL_*`, `SMS_*`, `WHATSAPP_*` | provider keys | Notification providers (section 7) |

### 1.6 Mock behaviours the backend must replace

These are the documented mock limitations (`api-contract.md` section 5). Everything else in the mock is meant to be matched exactly.

| Mock behaviour | Real backend must |
| -------------- | ----------------- |
| `xlsx` exports return CSV (`text/csv`, `.csv`) | Return real `.xlsx` files (ExcelJS). See 6.3 |
| Property logo is stored but not printed on PDFs | Print the logo in every PDF header. See 6.2 |
| Data lives in memory and resets on page reload, uploads too | Persist everything in PostgreSQL and object storage |
| Refresh accepts the previous bearer token, tokens never expire | Refresh from the HTTP-only cookie only, rotate it, access token lives 15 minutes. See 2.4 |
| Any password of 4 or more characters works for demo users | Real password hashing and verification. Seed password from `SEED_PASSWORD` |
| Reset and invite links are not emailed: the demo tokens `demo-reset` and `demo-invite` always work | Real single use tokens (reset 1 hour, invite 7 days), emailed through the notification service. See 2.4 |
| Nightly jobs are replayed over the seed, only penalty accrual runs on every request, invoice generation only on demand | Run all jobs on BullMQ schedules (section 5) |
| PDFs are one page plain text placeholders | Render real branded documents. See 6.2 |
| Derived fields (`status`, `daysToExpiry`, unit and tenant current lease) are recomputed on every request | Store or compute them deliberately. See 5 (`sync-statuses`) and 8 |

---

## 2. Contract foundations

### 2.1 Money in cents, rates in basis points

- Every money field name ends in `Cents` and is a JSON **integer** number of LKR cents. Rs. 125,000.00 is `12500000`. Never send strings or floats.
- Every rate field name ends in `Bps` and is an integer number of basis points: 100 = 1%, 1000 = 10%. `penaltyCapPct` is the one exception: a plain percentage of the invoice amount (for example `50` for 50%), `null` for no cap.
- All server side arithmetic uses integers and rounds **half up**. Reference implementation (`frontend/src/mocks/domain/rules.ts`):

```ts
/** Integer division rounding half up, for non negative values. */
export function roundDivide(numerator: number, denominator: number): number {
  return Math.floor((numerator * 2 + denominator) / (denominator * 2));
}
/** cents x bps / 10000, rounded half up. */
export const percentOf = (cents: number, bps: number) => roundDivide(cents * bps, 10_000);
export const dailyPenalty = (balanceCents: number, rateBps = 100) => percentOf(balanceCents, rateBps);
export const revisedRent = (rentCents: number, rateBps = 1000) => rentCents + percentOf(rentCents, rateBps);
```

- The proposal stores money as `NUMERIC(12,2)`. Keep it that way (see D14) and convert in exactly one place:

```ts
// common/money.ts
import { Prisma } from '@prisma/client';
export const toCents = (d: Prisma.Decimal): number =>
  d.mul(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toNumber();
export const fromCents = (cents: number): Prisma.Decimal => new Prisma.Decimal(cents).div(100);
```

- Validate every incoming `...Cents` with `Number.isInteger` (the mock rejects fractions with "Whole cents only", and amounts that must be positive with "Enter an amount above zero").
- Quantity x unit cost (maintenance cost lines) is `Math.round(quantity * unitCostCents)`. Allow quantity to be a decimal with at most 2 places and compute the line total in integer math with half up rounding.
- Documents and messages format money as "Rs. 125,000.00".

### 2.2 Dates, timestamps, timezone

| Kind | Format | Example | Notes |
| ---- | ------ | ------- | ----- |
| `IsoDate` | `YYYY-MM-DD` | `2026-12-02` | A calendar date in Asia/Colombo. Store as `@db.Date` |
| `IsoDateTime` | ISO 8601 with `+05:30` | `2026-12-02T09:05:00+05:30` | Store `timestamptz`, always serialise with the `+05:30` offset (the frontend and the seed test regex `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:30$`) |
| Month | `YYYY-MM` | `2026-12` | Invoice `period`, report `month`, dashboard `from` and `to` |

- "Today" for every business rule is the **Colombo calendar date**, never the server's UTC date. Use one clock helper (Luxon or date-fns-tz with `Asia/Colombo`) and inject it so tests and the seed can time travel.
- Never do `new Date("2026-12-02")` and then local getters: that shifts dates. Read `@db.Date` values with UTC accessors or format them through the helper.
- Sri Lanka has no daylight saving, so `+05:30` is always correct, but use the IANA zone in code.
- Lists and the UI display dates as "02 Dec 2026". Documents and messages must too (the mock renders ISO dates as "02 Dec 2026" in template text, match that).

### 2.3 IDs and human numbers

- `id` fields are opaque strings. Use UUIDs (D13). The mock uses `lse_0001` style, so never let the frontend parse ids.
- Human numbers are separate `number` fields, sequential per prefix and restarting each year:

| Entity | Format | Year taken from | Width |
| ------ | ------ | --------------- | ----- |
| Invoice | `INV-2026-000123` | invoice `issueDate` | 6 |
| Receipt | `RCT-2026-000045` | `paidAt` date | 6 |
| Maintenance job | `MJ-2026-0042` | `reportedAt` | 4 |

Allocate numbers from a `DocumentSequence` row (`key = "INV-2026"`) incremented atomically inside the same transaction as the insert, so there are no gaps from rollbacks and no duplicates under concurrency.

### 2.4 Authentication and token flow

```
POST /auth/login {email, password, rememberMe}
  -> 200 {user, accessToken, expiresIn: 900} + Set-Cookie: refresh token (HttpOnly)
Every request: Authorization: Bearer <accessToken>
On 401: client calls POST /auth/refresh once (cookie sent, old bearer header ignored)
  -> 200 {accessToken, expiresIn}, client retries the original request
  -> not ok: client clears the token and signs the user out
POST /auth/logout -> 204, cookie cleared, refresh token revoked
```

| Topic | Spec |
| ----- | ---- |
| Access token | JWT, 15 minutes (`expiresIn` is seconds, 900). Claims: user id, role, tenantId. Verify the user is still ACTIVE on each request (or on refresh at minimum) |
| Refresh token | Opaque random value, stored hashed, in an HTTP-only, `Secure` (except localhost), `SameSite=Lax` cookie with `Path=/api/v1/auth`. Rotate on every refresh and detect reuse (revoke the whole token family). `rememberMe: true` gives a long lifetime (30 days), false a short one (1 day or session) |
| Refresh endpoint | Reads **only** the cookie. The client also sends `Authorization: Bearer <expired token>`, ignore it. Mark the route PUBLIC so an expired bearer does not 401 it |
| Cross domain deploys | Two different registrable domains need `SameSite=None; Secure` plus CORS credentials. Same site (`app.x.lk` and `api.x.lk`) works with `Lax` |
| Login errors | 401 `INVALID_CREDENTIALS` for a wrong email or password (same message for both), 403 `ACCOUNT_DISABLED` for a disabled user. Login and refresh are called with `anonymous: true`, so they never trigger the refresh-and-retry loop |
| Login side effects | Update `lastLoginAt`, write an audit row (`LOGIN`). Logout writes `LOGOUT` |
| Forgot password | `POST /auth/forgot-password` always returns 204, whether or not the email exists. Email a single-use, time limited token link |
| Reset password | `POST /auth/reset-password {token, password}`, password at least 8 characters, 204. Revoke all refresh tokens afterwards. The token comes from the emailed link `/reset-password?token=...` (valid 1 hour, single use, 410 `TOKEN_INVALID` when expired or used). The page exists in the frontend (D7) |
| Set password (invite) | `POST /auth/set-password {token, password}`, 204. Sent when an admin creates a user: the invite email links to `/set-password?token=...` (valid 7 days, single use, 410 `TOKEN_INVALID`). The new user cannot sign in until a password is set. Revoke nothing, there are no sessions yet |
| Change password | `POST /auth/change-password {currentPassword, newPassword}`, new password at least 8 characters, 422 with `errors.currentPassword` when the current one is wrong. Write an audit row |
| Hashing | Argon2id (or bcrypt). Rate limit login and forgot-password by IP and by email. Account lockout after repeated failures (D17) |
| Frontend storage | The access token lives in memory plus `localStorage` (remember me) or `sessionStorage`. The refresh token is never visible to JavaScript |

### 2.5 Roles and scoping

Role codes (`Role` in `types.ts`): `SUPER_ADMIN`, `MANAGER`, `ACCOUNTANT`, `MAINTENANCE`, `TENANT`. Endpoint tables below use short codes:

| Code | Role | Code | Meaning |
| ---- | ---- | ---- | ------- |
| SA | Super Admin | PUBLIC | No token needed |
| MG | Manager | ANY | Any valid token, no particular role |
| AC | Accountant | | |
| MT | Maintenance | | |
| TN | Tenant | | |

Rules:

- A role not listed on an endpoint gets **403 `FORBIDDEN`**. Check the role in a guard before the handler runs.
- **TN is scoped.** `User.tenantId` links a tenant login to a tenant profile. A tenant only ever sees or touches records of their own leases: list endpoints silently filter to their own records, single-record endpoints return 403 for someone else's record. Scoping by lease: invoices, payments, receipts, penalties, ledger, balance, agreements, revisions, inspections, settlements, statements. Scoping by tenant: tenant profile, notifications.
- **MT is scoped to assigned jobs.** A maintenance user sees and edits only jobs where `assignedToId` is them, and cannot change the assignee or `chargeableToTenant`.
- **TN maintenance requests:** a tenant sees jobs on their lease **or** that they requested, can create a job only for their own unit (never chargeable, cannot assign), and can add photos only to a request they raised.
- **TN signing:** a tenant may only sign as `TENANT`.
- Role matrix (proposal section 10.1), R read, W create and edit, S sign or approve:

| Area | SA | MG | AC | MT | TN |
| ---- | -- | -- | -- | -- | -- |
| Users, roles, audit log | W | none | none | none | none |
| Billing settings | W | R | R | none | none |
| Property and units | W | W | R | R | own unit |
| Tenants and leases | W | W | R | none | own |
| Rent revisions | W | W | R | none | own |
| Invoices and payments | W | R | W | none | own |
| Penalties | W and waive | R | R | none | own |
| Maintenance jobs | W | W | R | assigned | request and own |
| Expenses | W | R | W | none | none |
| Inventory | W | W | R | update | none |
| Inspections | W | W | R | update | sign own |
| Deposit settlements | W and approve | W and approve | complete | none | sign own |
| Notifications | W | W | W | own inbox | own |
| Templates | W | W | R | none | none |
| Reports | R | R | R | none | own statement |
| Dashboard | R | R | R | R | none |

- Roles also have editable `permissions` strings (`RoleRecord`). The seeded lists are in section 9. Whether they drive enforcement is decision D6.
- Self protection: `PATCH /users/{id}` cannot disable or re-role your own account (409 `CONFLICT`).

### 2.6 403 versus 404 for scoped records

| Situation | Response |
| --------- | -------- |
| Id does not exist | 404 `NOT_FOUND` |
| Id exists but belongs to another tenant, or an MT job not assigned to the caller | **403 `FORBIDDEN`** (what the mock does and what the frontend expects) |
| Role not allowed on the endpoint | 403 `FORBIDDEN` |
| List endpoint, scoped role | 200 with only their own rows, never an error |

The portal request detail screen treats both 403 and 404 as "not available", every other screen shows the generic message. Ids are unguessable UUIDs, so 403 leaks little. Keep 403 unless D5 changes.

### 2.7 Error format

Every non 2xx response (`ApiErrorBody`): `{ statusCode, code, message, errors? }`. `message` is user safe, the frontend shows it in toasts. `errors` maps field path to a list of messages and feeds React Hook Form directly.

| Status | `code` | When |
| ------ | ------ | ---- |
| 401 | `UNAUTHENTICATED` | Missing, invalid or expired token |
| 401 | `INVALID_CREDENTIALS` | Wrong email or password on login |
| 403 | `FORBIDDEN` | Role not allowed, or a tenant touching another tenant's record |
| 403 | `ACCOUNT_DISABLED` | Login for a disabled user |
| 404 | `NOT_FOUND` | Unknown id |
| 409 | `CONFLICT` | State does not allow the action (unit already leased, settlement already approved, duplicate email, completing twice) |
| 422 | `VALIDATION_FAILED` | Invalid body or query. `errors`, for example `{ "email": ["Enter a valid email address"] }` |
| 500 | `INTERNAL_ERROR` | Unexpected failure, never leak internals |

Implementation notes:

- Add a global exception filter that produces this shape for everything, including Nest's own 404 for unknown routes and body parser errors (malformed JSON is 422 "The request body must be valid JSON").
- Add a validation pipe whose failures become 422 `VALIDATION_FAILED` with dotted field paths (`allocations.0.amountCents`, `emergencyContact.phone`). Unknown body fields are stripped or rejected consistently.
- Domain violations that are not field errors can also use 422 with an `errors` entry (for example `method: ["Deposit adjustments are created by the system"]` when `POST /payments` receives `DEPOSIT_ADJUSTMENT`). Use 409 for state conflicts.
- **Phone validation (mirror the frontend):** `0` plus 9 digits, or `+` plus 9 to 15 digits, for tenant phone, WhatsApp, emergency contact phone and user phone. NIC or passport, email and emergency contact are validated on the frontend with Zod, repeat those rules server side.
- Use Prisma error mapping: unique violation to 409, missing record to 404, never a raw 500.

### 2.8 Pagination, search, sort and filters

- Lists return `Paginated<T>`: `{ items, total, page, pageSize, totalPages }`.
- Standard query: `page` (default 1, minimum 1), `pageSize` (default 20, **max 500**, values above are clamped), `search` (case insensitive "contains" over the fields noted per endpoint, trimmed), `sort` (field name, prefix `-` for descending). `totalPages` is at least 1.
- Several screens fetch `ALL_ROWS` (`page=1&pageSize=500`) and filter in the browser, so the 500 row page must be fast. Add indexes (section 8) and never N+1 the denormalised display fields.
- Sort only on a whitelist of response field names per endpoint, fall back to the default sort noted in `api-contract.md` for an unknown field. Add a stable tiebreaker (id) so pages never overlap.
- Boolean params are the literal strings `true` or `false`. Multi value params are comma separated. Dates are `YYYY-MM-DD`, months `YYYY-MM`. Date range filters (`from`, `to`) are inclusive and compare on the Colombo calendar date.
- Filter types in `types.ts` (`UnitFilters`, `InvoiceFilters`, ...) extend `ListQuery` and are named in each endpoint row below.

### 2.9 Cross cutting rules

- **Audit.** Every create, update, delete, payment, waiver, void, approval, signature and settlement writes an `AuditLog` row (user, action, entity, entityId, before, after, ip, time). Actions: `LOGIN LOGOUT CREATE UPDATE DELETE PAYMENT WAIVE VOID APPROVE SIGN SETTLE`. Append only. Write it in the same transaction as the change. Do not log secrets or password fields. Job generated changes use a null user (`userId` and `userName` are nullable).
- **Ledger.** `LedgerEntry` is append only, corrections are reversing entries. `balanceAfterCents` is the running balance per lease, positive means the tenant owes money. Compute it inside the transaction under a row lock on the lease: `SELECT ... FROM "Lease" WHERE id = $1 FOR UPDATE`, read the latest `balanceAfterCents` for the lease, insert the row, commit. Index `(leaseId, seq)`.
- **Transactions.** Anything that touches money (payment plus allocations plus ledger plus receipt, invoice plus lines plus ledger, settlement completion) is one database transaction. Notifications are enqueued after commit.
- **Denormalised display fields** (`unitNo`, `tenantName`, `invoiceNumber`, `currentTenantName`, `currentUnitNo`, `assignedToName`, `recordedByName`, ...) are joined on read. The mock stores a copy, but a tenant rename should show everywhere, so join. Exception: snapshots that must not change (inspection line `replacementCostCents`, invoice `lineItems`, penalty `rateBps` and `overdueBaseCents`).
- **Uploads** are `multipart/form-data` with the file under field `file`, maximum 10 MB. See section 6.
- **OpenAPI.** Publish Swagger at `/api/docs` generated from the Nest decorators, with the same type names as `types.ts`.

---

## 3. API endpoints by module

Base path `/api/v1`. 125 endpoints: 47 are P1, 54 are P2, 24 are P3. This is the same set as `docs/api-contract.md` section 2, with priorities added. Request and response names refer to `frontend/src/lib/api/types.ts`. Filter types extend `ListQuery` (`page`, `pageSize`, `search`, `sort`).

**Priority:** **P1** needed for the core flow (log in, set up property, units, tenants, leases, then invoice, payment, receipt, dashboard, tenant portal basics). **P2** automation and finance (penalties, rent revisions, notifications, maintenance, expenses, reports, user admin). **P3** inventory, inspections, settlements and admin extras.

**Roles:** SA Super Admin, MG Manager, AC Accountant, MT Maintenance, TN Tenant (scoped to own records). Rows noted "TN sees only their own" are filtered silently.

### 3.1 Authentication

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| POST | `/auth/login` | PUBLIC | Body `LoginRequest` | `LoginResponse` (sets refresh cookie) | P1 |
| POST | `/auth/refresh` | PUBLIC | Body none (refresh cookie) | `RefreshResponse` | P1 |
| POST | `/auth/logout` | ANY | none | 204 (clears the cookie) | P1 |
| GET | `/auth/me` | ANY | none | `User` | P1 |
| POST | `/auth/forgot-password` | PUBLIC | Body `ForgotPasswordRequest` | 204 (always, to avoid revealing which emails exist) | P2 |
| POST | `/auth/reset-password` | PUBLIC | Body `ResetPasswordRequest` (password at least 8 characters, token valid 1 hour, single use) | 204 (410 `TOKEN_INVALID` when expired or used) | P2 |
| POST | `/auth/set-password` | PUBLIC | Body `SetPasswordRequest` (password at least 8 characters, invite token valid 7 days, single use) | 204 (410 `TOKEN_INVALID` when expired or used) | P2 |
| POST | `/auth/change-password` | ANY | Body `ChangePasswordRequest` | 204 | P2 |

### 3.2 Users, roles, audit, settings

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/users` | SA | Query `UserFilters`: role, status (search: name, email, phone) | `Paginated<User>` | P2 |
| GET | `/users/{id}` | SA | none | `User` | P2 |
| POST | `/users` | SA | Body `CreateUserRequest` (409 on duplicate email, `tenantId` required for role TENANT) | `User` (201) | P2 |
| PATCH | `/users/{id}` | SA | Body `UpdateUserRequest` (cannot disable or re-role yourself) | `User` | P2 |
| GET | `/roles` | SA | none | `RoleRecord[]` | P3 |
| PUT | `/roles/{id}/permissions` | SA | Body `UpdateRolePermissionsRequest` | `RoleRecord` | P3 |
| GET | `/audit-logs` | SA | Query `AuditLogFilters`: userId, action, entity, from, to (search: user, entity, entityId) | `Paginated<AuditLog>` | P3 |
| GET | `/settings/billing` | SA,MG,AC | none | `BillingSettings` | P1 |
| PUT | `/settings/billing` | SA | Body `UpdateBillingSettingsRequest` | `BillingSettings` | P1 |
| GET | `/settings/reminders` | SA,MG,AC | none | `ReminderSchedule` | P2 |
| PUT | `/settings/reminders` | SA,MG | Body `UpdateReminderScheduleRequest` | `ReminderSchedule` | P2 |

### 3.3 Property and units

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/properties` | SA,MG,AC,MT | Query list params (search: name, city) | `Paginated<Property>` | P1 |
| GET | `/properties/{id}` | SA,MG,AC,MT | none | `Property` | P1 |
| POST | `/properties` | SA,MG | Body `CreatePropertyRequest` | `Property` (201) | P2 |
| PATCH | `/properties/{id}` | SA,MG | Body `UpdatePropertyRequest` | `Property` | P1 |
| POST | `/properties/{id}/logo` | SA,MG | Body multipart `file` (image only, 422 otherwise) | `Property` (logo set) | P2 |
| GET | `/property/payment-info` | SA,MG,AC,MT,TN | none | `PaymentInfo` (name, contact and bank details, the only property data a tenant can read) | P1 |
| GET | `/me/tenant` | TN | none | `Tenant` (the signed in tenant) | P1 |
| PATCH | `/me/tenant` | TN | Body `UpdateMyContactRequest` (phone, email, whatsapp only) | `Tenant` | P1 |
| GET | `/me/notification-preferences` | TN | none | `NotificationPreferences` (all on by default) | P2 |
| PUT | `/me/notification-preferences` | TN | Body `NotificationPreferences` | `NotificationPreferences` (a switched off channel is skipped when sending to this tenant, in app alerts always arrive, critical notices always go by email, see 7.5) | P2 |
| GET | `/units` | SA,MG,AC,MT,TN | Query `UnitFilters`: propertyId, status, type, floor (search: unitNo, tenant name). TN sees only their own unit | `Paginated<Unit>` | P1 |
| GET | `/units/{id}` | SA,MG,AC,MT,TN | none | `Unit` | P1 |
| POST | `/units` | SA,MG | Body `CreateUnitRequest` (409 on duplicate `unitNo` in the property) | `Unit` (201) | P1 |
| PATCH | `/units/{id}` | SA,MG | Body `UpdateUnitRequest` (409 when changing `status` of a unit with a live lease) | `Unit` | P1 |

### 3.4 Tenants

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/tenants` | SA,MG,AC,TN | Query `TenantFilters`: status (search: name, ID number, email, phone, unit). TN sees only themselves | `Paginated<Tenant>` | P1 |
| GET | `/tenants/{id}` | SA,MG,AC,TN | none | `Tenant` | P1 |
| POST | `/tenants` | SA,MG | Body `CreateTenantRequest` (409 on duplicate `idNumber`) | `Tenant` (201, status PROSPECT) | P1 |
| PATCH | `/tenants/{id}` | SA,MG | Body `UpdateTenantRequest` | `Tenant` | P1 |

### 3.5 Leases, agreements and rent revisions

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/leases` | SA,MG,AC,TN | Query `LeaseFilters`: status, tenantId, unitId, expiringWithinDays (ACTIVE leases ending within N days, for example 30, 60, 90) | `Paginated<Lease>` | P1 |
| GET | `/leases/{id}` | SA,MG,AC,TN | none | `Lease` | P1 |
| POST | `/leases` | SA,MG | Body `CreateLeaseRequest` (409 when the unit already has a live lease or is under maintenance) | `Lease` (201, status ACTIVE, unit becomes OCCUPIED, tenant ACTIVE) | P1 |
| PATCH | `/leases/{id}` | SA,MG | Body `UpdateLeaseRequest` | `Lease` | P1 |
| POST | `/leases/{id}/renew` | SA,MG | Body `RenewLeaseRequest` | `Lease` | P1 |
| POST | `/leases/{id}/terminate` | SA,MG | Body `TerminateLeaseRequest` | `Lease` (status MOVE_OUT, unit becomes MOVING_OUT) | P1 |
| GET | `/leases/{id}/balance` | SA,MG,AC,TN | none | `LeaseBalance` | P1 |
| GET | `/leases/{id}/outstanding-charges` | SA,MG,AC,TN | none | `OutstandingCharge[]` (unpaid penalties and invoice balances a payment can be applied to, in AUTO allocation order: penalties, rent, maintenance, then oldest first) | P1 |
| GET | `/leases/{id}/ledger` | SA,MG,AC,TN | Query `LedgerFilters`: from, to (default sort `-createdAt`) | `Paginated<LedgerEntry>` | P1 |
| GET | `/leases/{id}/agreements` | SA,MG,AC,TN | none | `AgreementDocument[]` (newest version first) | P1 |
| POST | `/leases/{id}/agreements` | SA,MG | Body multipart: `file` (PDF or image), `notes` (optional). Each upload is a new version | `AgreementDocument` (201) | P1 |
| GET | `/leases/{id}/agreements/{agreementId}/download` | SA,MG,AC,TN | none | file | P1 |
| GET | `/leases/{id}/rent-revisions` | SA,MG,AC,TN | none | `RentRevision[]` (newest first) | P2 |
| POST | `/leases/{id}/rent-revisions` | SA,MG | Body `CreateRentRevisionRequest` (admin override of the date or rate) | `RentRevision` (201) | P2 |
| GET | `/rent-revisions` | SA,MG,AC,TN | Query `RentRevisionFilters`: leaseId, from, to (search: unit, tenant) | `Paginated<RentRevision>` | P2 |
| GET | `/rent-revisions/{id}/notice/pdf` | SA,MG,AC,TN | none | PDF notice | P2 |

### 3.6 Billing: invoices, payments, receipts, penalties

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/invoices` | SA,MG,AC,TN | Query `InvoiceFilters`: status, type, leaseId, tenantId, unitId, period, dueFrom, dueTo (search: number, tenant, unit, description; default sort `-dueDate`) | `Paginated<Invoice>` | P1 |
| GET | `/invoices/{id}` | SA,MG,AC,TN | none | `InvoiceDetail` (`lineItems` holds the labour and material lines of a MAINTENANCE invoice, empty otherwise) | P1 |
| POST | `/invoices` | SA,AC | Body `CreateInvoiceRequest` | `Invoice` (201, status DRAFT) | P1 |
| POST | `/invoices/generate` | SA,AC | Body `GenerateInvoicesRequest` | `GenerateInvoicesResponse` (idempotent per lease and period) | P1 |
| POST | `/invoices/{id}/send` | SA,AC | none | `Invoice` (sets `sentAt`) | P1 |
| POST | `/invoices/{id}/void` | SA,AC | Body `VoidInvoiceRequest` | `Invoice` (status VOID) | P1 |
| GET | `/invoices/{id}/pdf` | SA,MG,AC,TN | none | PDF | P1 |
| GET | `/payments` | SA,MG,AC,TN | Query `PaymentFilters`: leaseId, tenantId, method, from, to (default sort `-paidAt`) | `Paginated<Payment>` | P1 |
| GET | `/payments/{id}` | SA,MG,AC,TN | none | `PaymentDetail` | P1 |
| POST | `/payments` | SA,AC | Body `CreatePaymentRequest` | `CreatePaymentResponse` (201: payment with allocations, plus receipt) | P1 |
| POST | `/payments/{id}/reverse` | SA,AC | Body `ReversePaymentRequest` (`reasonType` MISTAKE, CHEQUE_BOUNCED or OTHER, `reason` at least 5 characters) | `PaymentDetail` (status REVERSED; 409 when already reversed or the method is `DEPOSIT_ADJUSTMENT`) | P2 |
| GET | `/receipts` | SA,MG,AC,TN | Query `ReceiptFilters`: leaseId, tenantId, from, to | `Paginated<Receipt>` | P1 |
| GET | `/receipts/{id}` | SA,MG,AC,TN | none | `Receipt` | P1 |
| GET | `/receipts/{id}/pdf` | SA,MG,AC,TN | none | PDF | P1 |
| GET | `/penalties` | SA,MG,AC,TN | Query `PenaltyFilters`: leaseId, tenantId, invoiceId, status, from, to (default sort `-date`) | `Paginated<Penalty>` | P2 |
| GET | `/penalties/{id}` | SA,MG,AC,TN | none | `Penalty` | P2 |
| POST | `/penalties/{id}/waive` | SA | Body `WaivePenaltyRequest` | `Penalty` (status WAIVED, audited) | P2 |

### 3.7 Maintenance

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/maintenance-jobs` | SA,MG,AC,MT,TN | Query `MaintenanceFilters`: status, priority, unitId, assignedToId, chargeableToTenant (search: number, title, unit, tenant; default sort `-reportedAt`). MT sees assigned jobs, TN sees jobs on their lease or that they requested | `Paginated<MaintenanceJob>` | P2 |
| GET | `/maintenance-jobs/{id}` | SA,MG,AC,MT,TN | none | `MaintenanceJobDetail` (cost lines and photos) | P2 |
| GET | `/maintenance-staff` | SA,MG | none | `MaintenanceStaff[]` (active MAINTENANCE users, for the assign picker) | P2 |
| POST | `/maintenance-jobs` | SA,MG,TN | Body `CreateMaintenanceJobRequest` (TN: own unit only, never chargeable, cannot assign) | `MaintenanceJob` (201: REQUESTED, or APPROVED when assigned) | P2 |
| PATCH | `/maintenance-jobs/{id}` | SA,MG,MT | Body `UpdateMaintenanceJobRequest` (status COMPLETED is rejected, use complete. MT cannot change assignee or chargeable) | `MaintenanceJob` | P2 |
| POST | `/maintenance-jobs/{id}/cost-lines` | SA,MG,MT | Body `CreateCostLineRequest` | `CostLine` (201) | P2 |
| DELETE | `/maintenance-jobs/{id}/cost-lines/{lineId}` | SA,MG,MT | none | 204 | P2 |
| POST | `/maintenance-jobs/{id}/photos` | SA,MG,MT,TN | Body multipart: `file` (image only, one per call, 409 on a cancelled job. TN: only on a request they raised) | `FileRef` (201) | P2 |
| POST | `/maintenance-jobs/{id}/complete` | SA,MG,MT | none | `MaintenanceJob` | P2 |
| POST | `/maintenance-jobs/{id}/invoice` | SA,AC | none | `Invoice` (201, type MAINTENANCE) | P2 |

### 3.8 Expenses

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/expense-categories` | SA,MG,AC | none | `ExpenseCategory[]` | P2 |
| POST | `/expense-categories` | SA,AC | Body `CreateExpenseCategoryRequest` (409 on duplicate name) | `ExpenseCategory` (201) | P2 |
| PATCH | `/expense-categories/{id}` | SA,AC | Body `UpdateExpenseCategoryRequest` (409 on duplicate name, renames follow onto existing expenses) | `ExpenseCategory` | P2 |
| DELETE | `/expense-categories/{id}` | SA,AC | Body none (409 while any expense uses the category) | 204 | P2 |
| GET | `/expenses` | SA,MG,AC | Query `ExpenseFilters`: categoryId, recurring, from, to (search: vendor, description, category; default sort `-date`) | `Paginated<Expense>` | P2 |
| GET | `/expenses/{id}` | SA,MG,AC | none | `Expense` | P2 |
| POST | `/expenses` | SA,AC | Body `CreateExpenseRequest` | `Expense` (201) | P2 |
| PATCH | `/expenses/{id}` | SA,AC | Body `UpdateExpenseRequest` | `Expense` | P2 |
| DELETE | `/expenses/{id}` | SA,AC | none | 204 | P2 |
| POST | `/expenses/{id}/receipt` | SA,AC | Body multipart: `file` | `FileRef` (201) | P2 |

### 3.9 Inventory and inspections

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/inventory-items` | SA,MG,AC,MT | Query `InventoryFilters`: unitId, category, condition (search: name, unit) | `Paginated<InventoryItem>` | P3 |
| POST | `/inventory-items` | SA,MG | Body `CreateInventoryItemRequest` | `InventoryItem` (201) | P3 |
| PATCH | `/inventory-items/{id}` | SA,MG,MT | Body `UpdateInventoryItemRequest` | `InventoryItem` | P3 |
| DELETE | `/inventory-items/{id}` | SA,MG | none | 204 | P3 |
| POST | `/inventory-items/{id}/photos` | SA,MG,MT | Body multipart: `file` (image, 422 otherwise) | `FileRef` (201, appended to `InventoryItem.photos`) | P3 |
| GET | `/inspections` | SA,MG,AC,MT,TN | Query `InspectionFilters`: leaseId, unitId, type, status (default sort `-date`) | `Paginated<Inspection>` | P3 |
| GET | `/inspections/{id}` | SA,MG,AC,MT,TN | none | `InspectionDetail` | P3 |
| POST | `/inspections` | SA,MG | Body `CreateInspectionRequest` (copies the unit inventory into lines. 409 if an unfinished inspection of that type exists) | `InspectionDetail` (201) | P3 |
| PATCH | `/inspections/{id}/lines/{lineId}` | SA,MG,MT | Body `UpdateInspectionLineRequest` (move-out: deduction is recalculated from replacement cost unless `deductionCents` is sent) | `InspectionLine` | P3 |
| POST | `/inspections/{id}/lines/{lineId}/photos` | SA,MG,MT | Body multipart: `file` (image) | `FileRef` (201) | P3 |
| POST | `/inspections/{id}/complete` | SA,MG,MT | none | `Inspection` (status COMPLETED) | P3 |
| POST | `/inspections/{id}/signatures` | SA,MG,TN | Body `CreateSignatureRequest` (TN may only sign as TENANT. Inspection must be COMPLETED. Becomes SIGNED when tenant and manager have both signed) | `Signature` (201) | P3 |
| GET | `/inspections/{id}/compare` | SA,MG,AC,TN | none | `InspectionComparison` (move-out only) | P3 |
| GET | `/inspections/{id}/pdf` | SA,MG,AC,MT,TN | none | PDF | P3 |

### 3.10 Deposit settlements

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/settlements` | SA,MG,AC,TN | Query `SettlementFilters`: status, leaseId | `Paginated<DepositSettlement>` | P3 |
| GET | `/settlements/{id}` | SA,MG,AC,TN | none | `SettlementDetail` | P3 |
| POST | `/settlements/{leaseId}` | SA,MG | none | `SettlementDetail` (creates or recalculates the DRAFT. Lease must be MOVE_OUT. 409 once approved) | P3 |
| POST | `/settlements/{id}/signatures` | SA,MG,TN | Body `CreateSignatureRequest` | `Signature` (201. Tenant plus manager moves DRAFT to PENDING_APPROVAL) | P3 |
| POST | `/settlements/{id}/approve` | SA,MG | none | `SettlementDetail` (409 unless PENDING_APPROVAL) | P3 |
| POST | `/settlements/{id}/complete` | SA,MG,AC | none | `SettlementDetail` (409 unless APPROVED) | P3 |
| GET | `/settlements/{id}/statement/pdf` | SA,MG,AC,TN | none | PDF | P3 |

### 3.11 Notifications and templates

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/notifications` | SA,MG,AC,MT,TN | Query `NotificationFilters`: channel, status, event, tenantId, unreadOnly, mine (staff: in app inbox of the caller). TN sees their own | `Paginated<Notification>` | P2 |
| POST | `/notifications/read-all` | SA,MG,AC,MT,TN | Query mine | 204 | P2 |
| POST | `/notifications/send` | SA,MG,AC | Body `SendNotificationRequest` (422 when no active template exists or the tenant switched that channel off, except email for a critical event, see 7.5) | `Notification` (201) | P2 |
| POST | `/notifications/{id}/read` | SA,MG,AC,MT,TN | none | `Notification` | P2 |
| GET | `/notification-templates` | SA,MG,AC | none | `NotificationTemplate[]` | P2 |
| PATCH | `/notification-templates/{id}` | SA,MG | Body `UpdateNotificationTemplateRequest` | `NotificationTemplate` | P2 |
| POST | `/notification-templates/{id}/preview` | SA,MG | Body `UpdateNotificationTemplateRequest` (unsaved subject or body) | `TemplatePreview` (rendered with sample data) | P2 |

### 3.12 Dashboard and reports

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/dashboard/summary` | SA,MG,AC,MT | Query `DashboardQuery`: from, to (months `YYYY-MM`, inclusive; default is the 12 months ending this month) | `DashboardSummary` | P1 |
| GET | `/reports/tenant-statement` | SA,MG,AC,TN | Query `TenantStatementQuery`: leaseId (required), from, to, format | `TenantStatementReport`, or a file when `format` is pdf or xlsx | P2 |
| GET | `/reports/income-expense` | SA,MG,AC | Query `IncomeExpenseQuery`: month (required, `YYYY-MM`), format | `IncomeExpenseReport`, or a file | P2 |
| GET | `/reports/profit-loss` | SA,MG,AC | Query `ProfitLossQuery`: year (required), format | `ProfitLossReport`, or a file | P2 |
| GET | `/reports/arrears` | SA,MG,AC | Query `ReportQuery`: format | `ArrearsReport`, or a file | P2 |
| GET | `/reports/occupancy` | SA,MG,AC | Query `ReportQuery`: format | `OccupancyReport`, or a file | P2 |

### 3.13 Files

| Method | Path | Roles | Input | Output | P |
| ------ | ---- | ----- | ----- | ------ | - |
| GET | `/files/{id}` | PUBLIC | none | the stored file (the URL itself acts as the signature, see Files in section 1) | P1 |

### 3.14 Per module notes the tables do not carry

Taken from the notes under each contract table:

- **Leases:** a lease whose `endDate` has passed while ACTIVE is reported as EXPIRED. `daysToExpiry` is whole days to `endDate`, negative when past. `expiringWithinDays=N` returns ACTIVE leases with `0 <= daysToExpiry <= N`.
- **Invoices and payments:** `POST /payments` rejects the method `DEPOSIT_ADJUSTMENT` (created only by settlements). `MANUAL` allocation requires `allocations` totalling no more than `amountCents`. Rent invoices are normally created by the monthly worker, `POST /invoices/generate` runs the same logic on demand. `GET /leases/{id}/outstanding-charges` must use the same eligibility as `POST /payments`, so the preview always matches the result.
- **Maintenance:** costs are locked once an invoice exists. Completing a chargeable job with costs and a lease creates a MAINTENANCE invoice due 14 days later. Completing a non chargeable job posts the cost as a "Repairs" expense. `POST /maintenance-jobs/{id}/invoice` covers a chargeable, completed job whose invoice was not created on completion. The pipeline shown in the UI is derived: Reported (REQUESTED), Assigned (APPROVED), In Progress, Completed, Invoiced (`invoiceId` set).
- **Expenses:** `recurring: true` is a monthly commitment, see 4.8.
- **Inventory:** MT may update only `condition`, `remarks` and photos of an item (not name, quantity, category or cost), cannot create or delete items. Inventory is not readable by TN.
- **Property:** `bank` is all four fields (`bankName`, `accountName`, `accountNumber`, `branch`) or none, 422 otherwise. `contactEmail` is required on create.
- **Inspections:** a MOVE_OUT inspection starts from the latest move-in findings, see 4.9. Item photos are reference pictures, line photos are evidence taken during one inspection. A completed inspection is locked for line edits only once SIGNED.
- **Settlements:** `POST /settlements/{leaseId}` takes a **lease id**, every other `{id}` is a settlement id.
- **Notifications:** placeholders are `{{snake_case}}`, see section 7.
- **Dashboard:** see 4.11 for exact definitions.
- **Files:** `GET /files/{id}` is PUBLIC because the signed URL itself is the credential.

---

## 4. Business rules

All money is integer cents and all rates integer basis points. Reference code: `frontend/src/mocks/domain/rules.ts` (pure functions) and `engine.ts` (state changes), with worked examples as unit tests in `frontend/src/mocks/__tests__/` (`rules.test.ts`, `api.test.ts`, `inventory-settlements.test.ts`, `maintenance-expenses.test.ts`, `reports-settings.test.ts`, `tenant-portal.test.ts`, `seed.test.ts`). **Port these tests to Jest first**, they are your executable spec.

### 4.0 Ledger postings at a glance

Every money event appends rows. `balance = previous + debit - credit`.

| Event | Ledger `type` | Debit | Credit | `sourceRef` |
| ----- | ------------- | ----- | ------ | ----------- |
| Invoice created (any type) | `INVOICE` | invoice amount | | `INVOICE` id |
| Late penalty accrued | `PENALTY` | penalty amount | | `PENALTY` id |
| Payment recorded (any method, full amount) | `PAYMENT` | | payment amount | `PAYMENT` id |
| Penalty waived | `WAIVER` | | unpaid part of the penalty | `PENALTY` id |
| Invoice voided | `REVERSAL` | | unpaid part of the invoice | `INVOICE` id |
| Settlement: damage charges | `ADJUSTMENT` | damages total (if above 0) | | `SETTLEMENT` id |
| Settlement: refund paid out | `ADJUSTMENT` | refund (if above 0) | | `SETTLEMENT` id |

Descriptions the UI shows (copy the style): `INV-2026-000123 Monthly rent 2026-12`, `Late penalty INV-2026-000123 (1% of Rs. 100,000.00)`, `Payment bank transfer ref ABC123`, `Penalty waived: <reason>`, `Void INV-2026-000123: <reason>`.

### 4.1 Rent invoicing

- **Trigger:** job `generate-invoices` (section 5) on `BillingSettings.billingDay` (default 25, range 1 to 28), or `POST /invoices/generate {period}` on demand (SA, AC). Both call the same service.
- **Period:** the job creates **next month's** invoice (run on 25 Nov creates period `2026-12`). The on demand endpoint takes any `YYYY-MM`.
- **Which leases:** status ACTIVE, MOVE_OUT or EXPIRED (the "live" statuses) that cover the period: `startDate <= last day of period` and, if `moveOutDate` is set, `moveOutDate >= first day of period`, else `endDate >= first day of period` (EXPIRED leases keep being billed until settled). DRAFT and CLOSED leases are never billed.
- **Invoice fields:** `type RENT`, `period`, `description "Monthly rent 2026-12"`, `amountCents` = the rent in effect on the invoice's `dueDate` (`lease.monthlyRentCents`, or the revised rent when the lease anniversary falls on or before the due date, see 4.2 and D1). Account credit is applied afterwards as a separate allocation (4.5). `issueDate` = the day the job ran, `dueDate` = `period` + `-` + `dueDay` (zero padded, `dueDay` is 1 to 28), `sentAt` set because it is sent immediately.
- **Idempotent:** at most one non void RENT invoice per lease and period. Enforce with a partial unique index (section 8) and make the service skip existing ones. Response `{period, created, skipped}`. A voided invoice does not block regeneration.
- **No proration:** a lease starting mid month is billed the full month (D4). A lease created after the billing day does not get its first month automatically: staff run `POST /invoices/generate` for that period (idempotent, only creates what is missing).
- **Manual invoices:** `POST /invoices` (SA, AC) creates a DRAFT with `issueDate`, `dueDate` as given, no `sentAt`. `POST /invoices/{id}/send` sets `sentAt` (idempotent, a second call keeps the first timestamp) and moves DRAFT to SENT.

**Invoice status is derived, never set directly except VOID (sticky):**

| Order | Condition | Status |
| ----- | --------- | ------ |
| 1 | already VOID | `VOID` |
| 2 | `paidCents >= amountCents` | `PAID` |
| 3 | today is after `dueDate` and a balance remains (also when partly paid) | `OVERDUE` |
| 4 | `paidCents > 0` | `PARTLY_PAID` |
| 5 | `sentAt` is set | `SENT` |
| 6 | otherwise | `DRAFT` |

`balanceCents = amount - paid` (0 when VOID). `paidCents` is the sum of allocations against the invoice. Today is the Colombo date. An invoice due today is not overdue until tomorrow.

**Void:** `POST /invoices/{id}/void {reason}` (SA, AC). 409 if already void. 409 if any payment is allocated to it ("Reverse the payment allocations before voiding a paid invoice": reverse the payment first with `POST /payments/{id}/reverse`, 4.4). Posts a `REVERSAL` credit for the unpaid amount and audits `VOID`.

**Worked example.** Lease rent Rs. 85,500.00 (`8550000`), `dueDay` 5. The job runs on 25 Nov 2026 and creates `INV-2026-000211`, period `2026-12`, issue 2026-11-25, due 2026-12-05, amount `8550000`, status SENT. On 6 Dec with nothing paid it is OVERDUE with balance `8550000`.

### 4.2 Annual rent increase (rent revision)

- **Formula:** `new_rent = current_rent + round(current_rent x rate)`, in integers: `new = old + roundDivide(old x rateBps, 10000)`.
- **Rate:** `Lease.rentIncreaseBps` if not null, else `BillingSettings.rentIncreaseBps` (default 1000 = 10%). Read it when the job runs.
- **Example:** Rs. 85,500.00 (`8550000`) at 1000 bps: increase `855000`, new rent `9405000` (Rs. 94,050.00). A lease with a per lease override of 800 bps and rent `10000000` goes to `10800000`.
- **Job:** `rent-revision` daily. For each ACTIVE lease while `nextRevisionDate <= today` **and** `nextRevisionDate <= endDate`: create a `RentRevision` with `effectiveDate = nextRevisionDate` (the anniversary, not today), update `lease.monthlyRentCents`, advance `nextRevisionDate` by 12 months, and notify. A `while` loop catches up if the job was down for days, each missed anniversary producing its own revision.
- **Never revised:** a lease that ends before its anniversary, and any lease that is not ACTIVE (MOVE_OUT, EXPIRED, CLOSED, DRAFT).
- **First anniversary:** `nextRevisionDate = startDate + 12 months` at lease creation.
- **Effect on invoices (D1, decided 2026-12-04):** the new rent applies from the **first invoice due on or after the anniversary**. The rent used for an invoice is the rent in effect on its `dueDate`. The monthly job runs on the 25th for the next month, so a lease whose anniversary is 1 to 5 Dec (due day 5) gets the December invoice, created on 25 Nov, at the NEW rent even though the daily revision job has not run yet. Implementation in the mock (`rentOnDate`): start from `lease.monthlyRentCents`, and while `nextRevisionDate <= dueDate` and `<= endDate` apply the increase and step 12 months, without persisting. The revision job later records the `RentRevision` and persists the rent as before, so nothing is raised twice. Invoices already issued keep their amount. Boundary: anniversary on the due date counts (new rent), anniversary the day after the due date does not (old rent). Unit tests: `frontend/src/mocks/__tests__/decisions.test.ts`.
- **Notice:** each revision gets a PDF notice (`GET /rent-revisions/{id}/notice/pdf`, `RentRevision.noticeDocument` is a `FileRef` whose `url` points at that endpoint), `noticeSentAt` is set, and a `RENT_REVISION_NOTICE` EMAIL is sent with the PDF attached.
- **Admin override:** `POST /leases/{id}/rent-revisions {effectiveDate, rateBps}` (SA, MG) creates a one off revision with a custom date and rate, applies it to `monthlyRentCents` and sends the notice. The mock does **not** advance `nextRevisionDate` here, so the regular anniversary revision still runs later. Keep that behaviour (the override is an extra step, not a reschedule) unless the client says otherwise.
- **Audit:** admin override writes `CREATE RentRevision`. Job revisions have a null user.
- **Ordering:** `GET /rent-revisions` default sort `-effectiveDate`, `GET /leases/{id}/rent-revisions` newest first.

### 4.3 Late penalties (reading "Rates and Rules")

The Rates and Rules screen edits `BillingSettings` (`GET|PUT /settings/billing`, PUT is SA only, audited `UPDATE`). The penalty job **reads these at run time**, never cached, so a change applies from the next run:

| Field | Meaning | Default | Validation (mock) |
| ----- | ------- | ------- | ----------------- |
| `billingDay` | Day of month the invoice job runs | 25 | integer 1 to 28 |
| `penaltyRateBps` | Daily penalty rate on the unpaid rent | 100 (1%) | integer 0 to 10000 |
| `penaltyGraceDays` | Free days after the due date. With 5, day 5 is free and the first penalty is on day 6 | 5 | integer 0 to 90 |
| `penaltyCapPct` | Max total penalty per invoice as a % of the invoice amount, `null` for no cap | 30 | number 0 to 1000 or null |
| `rentIncreaseBps` | Default annual increase (4.2) | 1000 | integer 0 to 10000 |

**Daily algorithm** (job `accrue-penalties`, date = today):

```
for each RENT invoice, status != VOID, lease status in (ACTIVE, MOVE_OUT, EXPIRED):
  balance = amount - paid                     skip if balance <= 0
  skip if daysBetween(dueDate, today) <= graceDays          // grace 5: day 5 free, first penalty on day 6
  skip if a penalty already exists for (invoice, today)     // idempotency key
  own = ALL penalties of this invoice (waived ones included, they still use cap room)
  base = balance                                            // unpaid RENT only, never penalties
  amount = roundDivide(base x rateBps, 10000)
  if capPct != null:
    cap = roundDivide(invoice.amount x capPct x 100, 10000)
    amount = min(amount, cap - sum(own.amount))
  skip if amount <= 0
  insert Penalty {date: today, overdueBaseCents: base, rateBps, amountCents: amount, status: ACCRUED}
  post ledger PENALTY debit
```

- Only **RENT** invoices accrue penalties. Maintenance and manual invoices do not.
- Decided 2026-12-04 (D2): simple only. There is no compounding setting. The base is the unpaid **rent** balance of the invoice, penalties never charge penalties. Penalties are separate payable items and are **not** part of the invoice amount, so they never change an invoice's `amountCents` or status.
- The row stores `rateBps` and `overdueBaseCents` as a snapshot of what was used.
- Waived penalties **do** count toward the cap, so waiving never lets more penalty accrue than the cap allows.
- Penalty status: `ACCRUED`, `PARTLY_PAID` (`0 < paid < amount`), `PAID`, `WAIVED`. Recompute after every allocation.
- Idempotency: unique `(invoiceId, date)`. The mock does not back fill days the job missed, and neither should v1 (you cannot reconstruct historical balances cheaply). Retries on the same day are safe.

**Worked example (defaults: grace 5, 1%, cap 30%).** Invoice Rs. 100,000.00 (`10000000`) due 2026-12-05. 10 Dec is day 5: no penalty. 11 Dec is day 6: the first penalty `100000` (Rs. 1,000.00). After day 10 (15 Dec) with no payment Rs. 5,000.00 (`500000`) has accrued. The cap of Rs. 30,000.00 (`3000000`) is reached on day 35 and nothing more accrues. If the tenant pays Rs. 42,000.00 after the run on day 7 (the Rs. 2,000.00 of penalties is cleared first, then Rs. 40,000.00 of rent), the base drops to `6000000` and day 8 charges `60000` (Rs. 600.00). Unit tests: `frontend/src/mocks/__tests__/decisions.test.ts` and `frontend/src/features/penalties/lib/__tests__/preview.test.ts`.

**Waiver:** `POST /penalties/{id}/waive {reason}` (SA only). Reason required, **minimum 5 characters** (422 otherwise). 409 if already WAIVED or already PAID. The waived amount is the **unpaid** part (`amount - paid`), posted as a `WAIVER` ledger credit. Sets `waivedById`, `waiveReason`, `waivedAt`, status `WAIVED`, audit `WAIVE`. Waived penalties disappear from outstanding charges and from the lease balance.

### 4.4 Payment allocation

`POST /payments` (SA, AC) with `CreatePaymentRequest`:

1. Validate: `amountCents` a positive integer, `method` in `CASH, BANK_TRANSFER, CHEQUE, CARD` (`DEPOSIT_ADJUSTMENT` is rejected), lease exists. `paidAt` defaults to now.
2. Load the lease's **outstanding charges**: every non waived penalty with `paid < amount`, and every non void invoice (any type) with `paid < amount`. This same list is returned by `GET /leases/{id}/outstanding-charges`.
3. **AUTO:** sort by kind (`PENALTY` first, then `RENT`, then `MAINTENANCE`), then `date` ascending (invoice due date, penalty accrual date), then id. Apply the payment to each in turn, `min(remaining, outstanding)`. An invoice of type `PENALTY` sorts with penalties. Leftover becomes `unallocatedCents`.
4. **MANUAL:** use the supplied `allocations` `[ {targetType, invoiceId | penaltyId, amountCents} ]`. Reject (422) when the total exceeds `amountCents`, when a target is not in the outstanding list for this lease, or when an amount is below 1 or above that target's outstanding. Leftover becomes `unallocatedCents`. Recommended: also reject duplicate targets in one request.
5. Insert `Payment`, one `PaymentAllocation` per target (with a `targetLabel` such as `Rent 2026-11` or `Penalty INV-2026-000123 2026-11-14`), update each invoice `paidCents` and status and each penalty `paidCents` and status.
6. Post one `PAYMENT` ledger credit for the **full** payment amount.
7. Create the `Receipt` (`RCT-YYYY-NNNNNN`, same amount, method and `issuedAt = paidAt`) and set `payment.receiptId`.
8. Audit `PAYMENT`. After commit enqueue `RECEIPT_ISSUED` (EMAIL, PDF attached).
9. Respond 201 `CreatePaymentResponse {payment (with allocations), receipt}`.

`Payment.allocatedCents = amount - unallocatedCents`.

**Worked example.** Open items: a Rs. 3,000.00 penalty (accrued 14 Nov), October rent Rs. 100,000.00, November rent Rs. 100,000.00. A Rs. 150,000.00 payment (`15000000`) allocates `300000` to the penalty, `10000000` to October and `4700000` to November, leaving November with `5300000` still due. The ledger gets one credit of `15000000`.

Concurrency: take a row lock on the lease (2.9) so two simultaneous payments cannot both allocate to the same invoice.

**Reversal (D15, decided 2026-12-04).** `POST /payments/{id}/reverse {reasonType, reason}` (SA, AC). `reasonType` is MISTAKE ("Recorded by mistake"), CHEQUE_BOUNCED ("Cheque bounced") or OTHER, required (422). `reason` is free text, required, minimum 5 characters (422). 409 if the payment is already REVERSED or its method is `DEPOSIT_ADJUSTMENT` (settlements own those). In one transaction:

1. Post a `REVERSAL` ledger **debit** for the full payment amount (description `Payment reversed (RCT-...): reason`), `sourceRef` the payment.
2. Take back **every** allocation row of the payment, including the `creditApplied` rows it gave to later invoices (4.5): lower each invoice's `paidCents` or each penalty's `paidCents` and re-derive the status (a PAID invoice past its due date becomes OVERDUE). The balances the payment cleared come back.
3. Set `Payment.status = REVERSED`, `reversedAt`, `reversedById`, `reversedByName`, `reverseReason`, `reverseReasonType`, and `unallocatedCents = 0` (a reversed payment is never a credit source).
4. Set `Receipt.status = REVERSED`. The receipt number is never reused or deleted, and the receipt PDF is stamped REVERSED (the screen shows a REVERSED banner with who, when and why).
5. Audit action `REVERSE` on `Payment` with the reason (new `AuditAction` value).

Reversed allocations are hidden from `InvoiceDetail.allocations` and `creditAppliedCents`. **Penalty backfill (decided 2026-12-04):** only for `reasonType` CHEQUE_BOUNCED, the days the invoice looked paid are charged after the ledger debit, in the same transaction. For each RENT invoice the payment had cleared, run the daily penalty rule (4.3) for every day from the day it looked paid (the payment date, or the invoice `issueDate` when the payment gave it credit, 4.5) up to the day **before** the reversal. Each day uses the usual rules: grace days, the unpaid rent after the reversal as the base, the per invoice cap (earlier penalties count), and days that already have a penalty are skipped (the `(invoiceId, date)` key), so it is idempotent. Today is left to the daily job. Backfilled penalties carry their own accrual dates and post `PENALTY` ledger debits dated those days. MISTAKE and OTHER never backfill. Unit tests: `decisions.test.ts` (backfill, no backfill, cap, grace). Reversing does not touch invoice status of VOID invoices. The frontend shows "Reverse payment" on the receipt detail screen for SA and AC (the receipt is the payment detail screen, and payments list rows open it) and a Reversed badge on the payments list.

### 4.5 Overpayment credit (D3, decided 2026-12-04: auto apply)

- If a payment exceeds everything outstanding, the excess is `Payment.unallocatedCents`. Example: Rs. 150,000.00 against one Rs. 100,000.00 invoice allocates `10000000`, leaves `5000000` unallocated, and the ledger balance becomes `-5000000`.
- `LeaseBalance.creditCents = max(0, -ledgerBalanceCents)` (the ledger balance is the single source). `ledgerBalanceCents` is the last ledger row's `balanceAfterCents` (0 when none).
- **Auto apply.** Whenever a new invoice is created (monthly job or `POST /invoices`), after the invoice and its ledger debit are written, apply credit to it: take the lease's POSTED payments with `unallocatedCents > 0`, oldest `paidAt` first (then id), and give the invoice `min(invoice amount remaining, payment.unallocatedCents)` from each until the invoice is covered or the credit runs out.
- Each use is a `PaymentAllocation` against the **original payment** with `creditApplied = true` and a normal `targetLabel` (`Rent 2026-12`). It lowers the payment's `unallocatedCents` and raises its `allocatedCents`, raises the invoice's `paidCents` (so the invoice can be PAID the moment it is created) and is returned in `InvoiceDetail.allocations`.
- **Ledger:** no money moves (the credit already sits inside the running balance), so write one informational row per invoice: type `CREDIT_APPLIED` (new `LedgerEntryType`), debit 0, credit 0, description `Credit applied to INV-...: Rs. x`, `sourceRef` the invoice. The balance after is unchanged.
- **Invoice detail** returns `creditAppliedCents` (sum of its live `creditApplied` allocations, 0 when none) and the screen shows a "Credit applied" line above "Paid" (Paid shows the cash paid, `paidCents - creditAppliedCents`).
- Credit goes to invoices only, never to penalties, and is applied once at creation (it is not retried later when the credit arrives after the invoice exists: a new payment allocates AUTO to open charges as usual).
- Reversing the payment undoes the credit it gave (4.4). A reversed payment is never used as credit.
- Unit tests: `frontend/src/mocks/__tests__/decisions.test.ts`.

### 4.6 Lease lifecycle and lease balance

| Action | Rules |
| ------ | ----- |
| `POST /leases` | Two request flow on the frontend (lease, then agreement upload), see D23. 422 if `endDate <= startDate`. 409 if the unit already has a live lease or its status is MAINTENANCE. Creates status ACTIVE, sets `initialRentCents = monthlyRentCents`, `nextRevisionDate = startDate + 12 months`, unit to OCCUPIED, tenant to ACTIVE. Audit `CREATE`. `dueDay` 1 to 28 |
| `PATCH /leases/{id}` | Only `endDate`, `dueDay`, `depositCents`, `rentIncreaseBps` (nullable). 422 if `endDate <= startDate` |
| `POST /leases/{id}/renew` | Only ACTIVE or EXPIRED, else 409. `endDate` must be after the current end date (422). Sets status ACTIVE, optional new `monthlyRentCents` |
| `POST /leases/{id}/terminate` | Only ACTIVE or EXPIRED, else 409. Sets MOVE_OUT and `moveOutDate`, and sets the unit to **MOVING_OUT** (D24, decided 2026-12-04, new `UnitStatus` value). `reason` required (min 2 chars), stored in the audit row. Settlement completion sets the unit to VACANT |
| Expiry | ACTIVE with `endDate < today` is reported EXPIRED. The `sync-statuses` job persists it |
| Live statuses | ACTIVE, MOVE_OUT, EXPIRED. A unit may have at most one live lease (enforce with a partial unique index). `Unit.currentLeaseId` and `currentTenantName` come from the live lease |
| Units | `PATCH /units/{id}` returns 409 when changing `status` of a unit with a live lease. `unitNo` is unique per property (409, case insensitive) |
| Tenants | `POST /tenants` creates status PROSPECT, 409 on duplicate `idNumber` (case insensitive). `currentUnitNo` comes from the live lease |

`GET /leases/{id}/balance` returns `LeaseBalance`: `rentDueCents`, `penaltiesDueCents`, `maintenanceDueCents` (sums of the outstanding charges by kind), `totalOutstandingCents` (their sum), `creditCents`, `ledgerBalanceCents`, `overdueInvoiceCount` (invoices with status OVERDUE on the lease).

### 4.7 Maintenance and maintenance invoicing

**Job lifecycle:** `REQUESTED` (no assignee) or `APPROVED` (created with an assignee, or assigned later while REQUESTED), then `IN_PROGRESS`, `COMPLETED`, or `CANCELLED`. `number` is `MJ-YYYY-NNNN`. At creation the job links the unit's live lease (`leaseId`, `tenantName`) if any, else `leaseId` is null.

- `PATCH` rules: status `COMPLETED` is rejected (422 "Use the complete action"), a COMPLETED job cannot be edited (409), MT cannot send `assignedToId` or `chargeableToTenant` (403). The mock allows any other status value. **MT can start (IN_PROGRESS), complete, add cost lines and photos, but cannot assign, cancel or change `chargeableToTenant`** (403). Recommended transitions: REQUESTED to APPROVED, CANCELLED. APPROVED to IN_PROGRESS, CANCELLED. IN_PROGRESS to CANCELLED. Reject going back.
- A tenant created request is never chargeable and cannot assign. It starts REQUESTED.
- **Cost lines:** `type LABOUR | MATERIAL`, `description`, `quantity > 0`, `unitCostCents >= 0` (422 otherwise), `totalCents = round(quantity x unitCostCents)`. `MaintenanceJob.totalCostCents` is the sum of lines. 409 when the job is CANCELLED ("Cannot add costs to a cancelled job") and 409 once an invoice exists ("costs are locked"). Deleting a line has the same invoice lock, unknown line is 404.
- **Complete** (`POST /maintenance-jobs/{id}/complete`, SA, MG, MT assigned): 409 if already COMPLETED or CANCELLED. Sets COMPLETED and `completedAt`, then:
  - **Chargeable, has a lease, `totalCostCents > 0`, no invoice yet:** create a MAINTENANCE invoice in the same transaction: `description "Maintenance MJ-2026-0042: <title>"`, `amountCents = totalCostCents`, `issueDate` = completion date, `dueDate` = issue date + 14 days, sent immediately, `maintenanceJobId` set, `job.invoiceId` set, and an `InvoiceLine` snapshot per cost line (type, description, quantity, unitCostCents, totalCents). The lines sum to `amountCents`.
  - **Not chargeable, `totalCostCents > 0`:** post an `Expense` in category "Repairs": `amountCents = totalCostCents`, `date` = completion date, `vendor` = assignee name or "Contractor", `description "MJ-2026-0042 <title> (unit A-101)"`, `recurring false`, `createdById` = the user completing it. The category must exist (it is seeded and protected by the delete rule).
  - Chargeable with no lease, or no costs: nothing is posted. A chargeable job with no costs at completion can be invoiced later once costs exist, but costs are locked only after an invoice, so add them before calling `POST /maintenance-jobs/{id}/invoice`.
- `POST /maintenance-jobs/{id}/invoice` (SA, AC): 409 when there is no lease, the job is not chargeable, an invoice exists, or total cost is 0.
- **Voided maintenance invoice:** the mock leaves `invoiceId` set, so the job stays locked. See D18.
- **Chargeable locks on close:** once COMPLETED the job cannot be edited (409), so `chargeableToTenant` is fixed from completion on, and costs lock when the invoice exists. The pipeline stage Invoiced is derived from `invoiceId`.
- **Photos:** images only (422 otherwise), one per call, 409 on a CANCELLED job, allowed after completion. Returned oldest first in `MaintenanceJobDetail.photos`.
- **Scoping and pipeline:** see 2.5. Open jobs (`openMaintenanceJobs` on the dashboard) are everything not COMPLETED or CANCELLED.

**Worked example.** Chargeable job MJ-2026-0042 with labour 2 x Rs. 4,500.00 (`900000`) and material 1 x Rs. 7,800.00 (`780000`): `totalCostCents = 1680000`. Completed on 2026-12-04: invoice `INV-2026-000230` for `1680000`, due 2026-12-18, with two line items. If the same job were not chargeable, a "Repairs" expense of `1680000` is posted instead.

### 4.8 Recurring expenses

- An expense with `recurring: true` is a monthly commitment. Job `recurring-expenses` (1st of each month, 02:00) posts a copy of the **most recent expense of each (category, vendor) pair**, as long as that most recent expense has `recurring: true`.
- The copy has the same `categoryId`, `vendor`, `description`, `amountCents`, `recurring: true`, `createdById` of the source, `date` = the 1st of the month, no receipt file.
- Idempotent: never post twice for the same month, category and vendor. Use a unique key on `(categoryId, vendor, month)` for system generated rows (a `recurringKey` column) and `INSERT ... ON CONFLICT DO NOTHING`.
- **Ending a series:** set the latest copy to `recurring: false` (`PATCH /expenses/{id}`). The next run sees a non recurring latest row and stops.
- `ExpenseCategory.recurringDefault` only pre-fills the "Repeat monthly" switch on the add expense form. It does not post anything.
- Categories: unique name (409 on create and rename, case insensitive). A rename updates `categoryName` on existing expenses. Delete is 409 while any expense uses the category. "Repairs" is used by maintenance completion, so it can only be deleted if unused (it never is in seed).
- If the job was down on the 1st, a later run still posts with `date` = the 1st of that month (the uniqueness key makes catch up safe). Deleting the latest copy makes the previous row the "most recent" again, so the next run copies that one. Expected, no special handling.

### 4.9 Inspections, signatures and the move-out comparison

- **Create** (`POST /inspections`, SA, MG): `leaseId`, `type MOVE_IN | MOVE_OUT`, `date`, optional `inspectorId` (default the caller), optional `notes`. 409 if an unfinished inspection of that type exists for the lease (any status except SIGNED). Status `SCHEDULED` when `date` is in the future, else `IN_PROGRESS`. Returns `InspectionDetail`.
- **Lines are copied at creation:**
  - MOVE_IN: one line per inventory item of the unit (`quantityExpected = quantityFound = item.quantity`, `condition = item.condition`).
  - MOVE_OUT: starts from what the **latest move-in inspection of the lease found**: `quantityExpected` and `quantityFound` = the move-in `quantityFound`, `condition` = the move-in condition, so the comparison is like for like. Fall back to the unit inventory when there is no move-in.
  - Copy `replacementCostCents` from the inventory item onto the line (snapshot). Later price edits must not change an open or signed inspection.
- **Update a line** (`PATCH /inspections/{id}/lines/{lineId}`, SA, MG, MT): any of `quantityFound` (integer, 0 or more), `condition`, `remarks`, `deductionCents`. A SCHEDULED inspection becomes IN_PROGRESS on the first edit. 409 when the inspection is SIGNED. A line of another inspection is 403.
- **Deduction rule (MOVE_OUT only):** recalculate `deductionCents` on every update of `quantityFound` or `condition`, unless the request sends `deductionCents` (staff override wins and sticks until the next recalculating edit):

```
found   = condition == MISSING ? 0 : quantityFound
missing = max(0, quantityExpected - found)
damaged = (condition == DAMAGED && found > 0) ? 1 : 0
deduction = (missing + damaged) x replacementCostCents
```

  Example: expected 3 curtain rods, found 2, replacement Rs. 6,000.00 gives `600000`. A DAMAGED wardrobe (found 1 of 1) at Rs. 70,000.00 gives `7000000`. A MISSING fridge (qty 1) at Rs. 120,000.00 gives `12000000`.
- `Inspection.totalDeductionCents` is the sum of line deductions for MOVE_OUT, 0 for MOVE_IN. Recompute after each line change.
- **Complete** (`POST /inspections/{id}/complete`, SA, MG, MT): 409 if already COMPLETED or SIGNED. Sets COMPLETED. Lines stay editable until SIGNED so deductions can still be adjusted.
- **Signatures** (`POST /inspections/{id}/signatures`, SA, MG, TN): the inspection must be COMPLETED (409 otherwise). 409 if that signer type has already signed. TN may only sign as TENANT (403), and only on their own lease. Store the PNG, `signerName`, the caller IP and time. When both TENANT and MANAGER have signed the inspection becomes SIGNED. Audit `SIGN`.
- **Compare** (`GET /inspections/{id}/compare`, move-out only, 422 for a move-in): one `InspectionComparisonLine` per move-out line joined to the latest move-in line by `itemId`. `change` is derived:

| Order | Condition | `change` |
| ----- | --------- | -------- |
| 1 | move-out condition MISSING or move-out quantity < move-in quantity | `MISSING` |
| 2 | move-out condition DAMAGED | `DAMAGED` |
| 3 | condition rank worse than move-in | `WORSE` |
| 4 | condition rank better | `BETTER` |
| 5 | otherwise | `UNCHANGED` |

  Rank: NEW 0, GOOD 1, FAIR 2, POOR 3, DAMAGED 4, MISSING 5. `suggestedDeductionCents` uses the deduction rule, `appliedDeductionCents` is the line's current deduction. Totals are the sums.

### 4.10 Deposit settlement

**Formula:** `refund = deposit - outstanding_rent - late_penalties - maintenance_charges - damage_charges`. A negative result is a **balance due** from the tenant, not a refund.

| Input | Source |
| ----- | ------ |
| `depositCents` | `Lease.depositCents` |
| `outstandingRentCents`, `penaltiesCents`, `maintenanceCents` | The lease balance (`rentDueCents`, `penaltiesDueCents`, `maintenanceDueCents`) at calculation time |
| `damagesCents` | `totalDeductionCents` of the latest MOVE_OUT inspection (0 if none) |

**Workflow and statuses:**

| Step | Endpoint | Rules |
| ---- | -------- | ----- |
| Lease to MOVE_OUT | `POST /leases/{id}/terminate` | |
| Move-out inspection completed, signed by both | inspections | |
| Calculate | `POST /settlements/{leaseId}` (SA, MG) | Lease must be MOVE_OUT (409 otherwise). **Reject with 409 while the move-out inspection is missing, SCHEDULED or IN_PROGRESS** (decided 2026-12-03, enforced by the mock since 2026-12-04): a settlement may only be calculated once the inspection is COMPLETED or SIGNED. Creates the DRAFT, or recalculates it in place while DRAFT or PENDING_APPROVAL. 409 once APPROVED or COMPLETED. Audit `SETTLE` |
| Sign | `POST /settlements/{id}/signatures` (SA, MG, TN) | Only while DRAFT or PENDING_APPROVAL (409 otherwise). 409 on a duplicate signer. When TENANT and MANAGER have both signed, DRAFT becomes PENDING_APPROVAL. Audit `SIGN` |
| Approve | `POST /settlements/{id}/approve` (SA, MG) | 409 unless PENDING_APPROVAL. Sets APPROVED, `approvedById`, `approvedAt`. Audit `APPROVE` |
| Complete | `POST /settlements/{id}/complete` (SA, MG, AC) | 409 unless APPROVED. **Completing twice must 409 and never post the deposit adjustment twice** |

**Completion, in one transaction:**

1. If `damagesCents > 0`: ledger `ADJUSTMENT` debit of `damagesCents` ("Damage charges from move-out inspection").
2. `totalOwed = outstandingRent + penalties + maintenance + damages`. `applied = min(deposit, totalOwed)`. If `applied > 0`: record a `DEPOSIT_ADJUSTMENT` payment of `applied` through the normal AUTO allocation (reference `Settlement <id>`), **no receipt**, no receipt notification. Because damage charges are not an invoice, the part of `applied` that covers damages shows as `unallocatedCents` on that payment. That is expected, ignore `unallocatedCents` for `DEPOSIT_ADJUSTMENT` rows when showing credit.
3. If `refundCents > 0`: ledger `ADJUSTMENT` debit of `refundCents` ("Deposit refund paid to tenant").
4. Set the settlement COMPLETED and `completedAt`, the lease CLOSED, the unit VACANT (it was MOVING_OUT since termination), the tenant FORMER.
5. After commit enqueue `SETTLEMENT_STATEMENT` EMAIL with the statement PDF (`refund` = absolute amount formatted, `outcome` = `refund` or `balance due`).

The UI calls approve then complete as one action for SA and MG (D25 asks whether to merge them). If complete fails the settlement stays APPROVED and the UI offers Complete on its own (SA, MG, AC). Keep both calls separate and individually safe.

**Worked examples.**

| | Deposit | Rent due | Penalties | Maintenance | Damages | Refund |
| - | ------- | -------- | --------- | ----------- | ------- | ------ |
| A | Rs. 200,000.00 (`20000000`) | 50,000.00 | 10,000.00 | 5,000.00 | 12,000.00 | **Rs. 123,000.00** (`12300000`) |
| B | Rs. 100,000.00 | 120,000.00 | 20,000.00 | 0 | 0 | **minus Rs. 40,000.00** (`-4000000`, balance due) |

In B, completion applies the whole Rs. 100,000.00 deposit to the oldest charges (penalties first, then rent), posts no refund, closes the lease and leaves Rs. 40,000.00 owed on the ledger and on the unpaid invoice. Staff can still record a payment on the closed lease for the balance.

Edge cases:

- Mark the tenant FORMER only if they have no other live lease (the mock does it unconditionally, a tenant with two leases is not in the seed).
- Signed settlements are locked: the figures cannot change after approval. Recalculation while PENDING_APPROVAL keeps existing signatures (the mock does). Consider clearing signatures if the refund changes, ask Dunith before doing so.
- `GET /settlements/{id}/statement/pdf` shows each deduction line, the signatures and the outcome.

### 4.11 Dashboard and report definitions

All reports use the same definitions so the dashboard, the income report and the P&L agree.

| Figure | Definition |
| ------ | ---------- |
| Billed (month M) | Sum of `amountCents` of non void, non PENALTY invoices whose **due date** is in M |
| Collected (month M) | Sum of payments with `method != DEPOSIT_ADJUSTMENT` whose `paidAt` Colombo date is in M |
| `collectionRatePct` | `round(collected / billed x 100)` capped at 100, 0 when billed is 0 |
| Income (month M) | Cash received in M split by what the payment allocations paid: rent invoices, maintenance invoices, penalties (`PENALTY` allocations and PENALTY type invoices). `totalCents` is the sum. The mock includes DEPOSIT_ADJUSTMENT payments here, which is inconsistent with Collected. Exclude them (D8) |
| Expenses (month M) | Sum of expenses with `date` in M, by category, largest first |
| Net | Income minus expenses |
| `outstanding.totalCents` | Sum of `totalOutstandingCents` of live leases |
| `outstanding.overdueCents` | Sum of balances of OVERDUE non PENALTY invoices |
| `outstanding.penaltiesCents` | Unpaid penalties on live leases |
| `penaltiesThisMonthCents` | Non waived penalties accrued in the current month |
| Units | Counts by status, `occupancyPct = round(occupied / total x 100)` (0 when no units) |
| Expiring leases | ACTIVE leases with `0 <= daysToExpiry <= 30, 60, 90` (cumulative counts), `upcoming` soonest first, max 10 within 90 days |
| `openMaintenance` | Jobs not COMPLETED or CANCELLED, URGENT then HIGH then MEDIUM then LOW, then oldest `reportedAt`, max 5 |
| `topOverdueTenants` | Live leases with OVERDUE non PENALTY invoices: `overdueCents` = overdue invoice balances plus unpaid penalties, largest first, max 5, with `oldestDueDate` and `daysOverdue` |
| `recentPayments` | Newest first, max 5, not DEPOSIT_ADJUSTMENT, paid within the range |
| `recentActivity` | Newest first, max 8: recent payments, maintenance requests and completions, rent revisions, approved settlements. Each has a `tone` (`blue green orange red purple teal`). Derive from the audit log or source tables |
| `/dashboard/summary?from&to` | KPI blocks (`units`, `collections`, `outstanding`, `expiringLeases`) always describe today and the current month. Only `range`, `monthlyCollections`, `monthlyIncomeExpense` and `recentPayments` follow `from` and `to` (months `YYYY-MM` inclusive, default the 12 months ending this month, swapped if reversed, at most 36 months) |

| Report | Definition |
| ------ | ---------- |
| Tenant statement (`leaseId` required, `from`, `to`) | Default `from` = the later of lease start and 12 months ago, default `to` = today. `openingBalanceCents` = `balanceAfterCents` of the last ledger row before `from` (0 if none). `entries` are ledger rows in the range. `totalChargesCents` = sum of debits, `totalPaymentsCents` = sum of credits, `closingBalanceCents = opening + charges - payments` |
| Income and expense (`month` required `YYYY-MM`) | `IncomeExpenseReport`: income by rent, maintenance, penalties, expenses by category, net |
| Profit and loss (`year` required, 2000 to 2100) | 12 `ProfitLossMonth` rows, year totals, year expenses by category |
| Arrears (as of today) | Per live lease, unpaid non void non PENALTY invoice balances bucketed by days past due: `currentCents` (not yet due), `days1to30Cents`, `days31to60Cents`, `days61PlusCents`, plus unpaid `penaltiesCents`. Only leases with a total above 0, largest first |
| Occupancy (as of today) | MOVING_OUT units count as occupied (a tenant is still in and paying rent). Totals by status, `byBlock` (block = unit number before the dash), `vacant` (VACANT and MAINTENANCE units, vacant first then by `unitNo`), `potentialRentLostCents` = sum of `baseRentCents` of those, 12 month `trend` (current month uses live counts, earlier months count units with a non DRAFT lease that started by month end and was ACTIVE or ended on or after month end) |

Validation: missing `leaseId` is 422 (`leaseId: ["Required"]`), a bad month is 422 (`month: ["Use the format YYYY-MM"]`), a bad year is 422, `format` other than `json`, `pdf`, `xlsx` is 422. TN may only read their own lease statement (403 otherwise). Reports are SA, MG, AC only. Performance target: reports under 10 seconds, common pages under 2 seconds.

---

## 5. Scheduled jobs

BullMQ repeatable jobs on Redis, one queue per concern (`scheduled`, `notifications`, `documents`). Every cron uses `tz: "Asia/Colombo"`. The first seven rows are the proposal's list (section 7), `sync-statuses` is added because the mock derives statuses on every request.

| Job | Schedule (Asia/Colombo) | What it does | Idempotency |
| --- | ----------------------- | ------------ | ----------- |
| `sync-statuses` (new) | Daily 00:05 | Flip invoices to OVERDUE or back, mark ACTIVE leases past `endDate` as EXPIRED. Must run before the penalty job | Pure function of today, safe to repeat |
| `generate-invoices` | Daily 00:30, acts when today is the billing day | Create next month's RENT invoices for live leases (4.1) | Unique `(leaseId, period)` for non void RENT invoices. Also keep a `JobRun(name, runDate)` row. Recommended: act on any day `>= billingDay` until the period has a successful run, so a missed day self heals |
| `accrue-penalties` | Daily 01:00 | One penalty per overdue RENT invoice per day (4.3) | Unique `(invoiceId, date)` |
| `rent-revision` | Daily 01:30 | Apply annual increases, create notices, notify (4.2) | Unique `(leaseId, effectiveDate)`, only while `nextRevisionDate <= today` |
| `recurring-expenses` | 1st of month 02:00 | Re-post recurring expenses (4.8) | Unique `recurringKey (categoryId, vendor, month)` |
| `backup` | Daily 03:00 | Encrypted database and storage backup, 30 day retention, quarterly restore test | One backup per date, alert on failure |
| `monthly-statements` | 1st of month 06:00 | Generate the previous month's tenant statement PDF and send `MONTHLY_STATEMENT` EMAIL per live lease | Unique `(leaseId, period)` on a statement log, notification dedupe key |
| `lease-expiry-alerts` | Daily 08:00 | `LEASE_EXPIRY_90`, `60`, `30` at those distances from `endDate` for ACTIVE leases when the switch is on (section 7) | Notification dedupe key `(event, leaseId, date)` |
| `payment-reminders` | Daily 09:00 | `PAYMENT_REMINDER`, `PAYMENT_DUE_TODAY`, `OVERDUE_NOTICE` (section 7) | Notification dedupe key `(event, invoiceId, channel, date)` |

Rules for all jobs:

- **Idempotent and retried.** Use deterministic BullMQ `jobId = "<name>:<YYYY-MM-DD>"`, `attempts: 5` with exponential backoff, and log every run to a `JobRun` table (name, run date, status, counts, error). A rerun for the same date must never duplicate money records.
- **Failure alert.** A job that exhausts retries notifies SUPER_ADMIN (in-app plus email) and marks `JobRun` failed.
- **Time travel.** Every job takes the date as a parameter and reads "now" from the injected clock. Add a dev CLI `pnpm job:run <name> --date=YYYY-MM-DD` so you can replay days. The seed script uses it (section 9), and so should the time-mocked tests across month and year boundaries (proposal section 12).
- **Settings are read when the job runs**, not at boot (`BillingSettings`, `ReminderSchedule`).
- **No back filling** of missed penalty days in v1 (4.3). Invoices and expenses are protected by the self healing rules above.
- **Order on one night:** 00:05 statuses, 00:30 invoices, 01:00 penalties, 01:30 revisions, 02:00 recurring expenses, 03:00 backup.
- Sending work (email, SMS, WhatsApp, PDF rendering) is queued, not done inline in the job, so one slow provider cannot block billing.

---

## 6. Files, PDFs and exports

### 6.1 Uploads and stored files

`FileRef`: `{ id, name, contentType, sizeBytes, url }`. Store a `File` row (id, original name, content type, size, storage key, uploader, created at) and the bytes in object storage (S3 or R2 in production, MinIO or local disk in development, behind one `StorageService` interface).

| Upload | Endpoint | Field | Allowed types | Notes |
| ------ | -------- | ----- | ------------- | ----- |
| Lease agreement | `POST /leases/{id}/agreements` | `file`, `notes` (optional) | PDF or image | Each upload is a new `AgreementDocument` version (max version + 1). List is newest first. Download via `/leases/{id}/agreements/{agreementId}/download`. A mismatched `agreementId` for that lease is 403 |
| Property logo | `POST /properties/{id}/logo` | `file` | Image only, 422 otherwise | PNG, JPG or SVG. Returns the `Property` with `logo` set |
| Expense receipt | `POST /expenses/{id}/receipt` | `file` | PDF or image | Replaces the previous one |
| Maintenance photo | `POST /maintenance-jobs/{id}/photos` | `file` | Image only | One per call, 409 on a cancelled job |
| Inventory item photo | `POST /inventory-items/{id}/photos` | `file` | Image only, 422 | Appended to `InventoryItem.photos`, returned oldest first |
| Inspection line photo | `POST /inspections/{id}/lines/{lineId}/photos` | `file` | Image | 409 when the inspection is SIGNED |
| Signature | JSON body `imageDataUrl` | | `data:image/png;base64,...` | Decode to a PNG file, store it, return as `Signature.image` |

- **Limits:** 10 MB per file (422 with `errors.file: ["Maximum size is 10 MB"]`), a missing file is 422 (`file: ["A file is required"]`).
- **Validate by content, not by name:** sniff the magic bytes, reject a PDF that is really an executable, strip path parts from the original name. The frontend uploads from phone cameras (`accept="image/*" capture`), so expect large JPEGs, consider generating a thumbnail or resizing to 2000 px server side.
- **Serving.** `FileRef.url` is a **signed, time limited, absolute URL** that works in an `<img>` tag with no Authorization header: `{PUBLIC_API_URL}/api/v1/files/{id}?exp=<unix>&sig=<hmac>`. `GET /files/{id}` is PUBLIC, it checks `exp` and the HMAC (id plus expiry, secret `FILE_URL_SECRET`) and streams the file with its stored `Content-Type` and `Content-Disposition: inline; filename="..."`. Sign a fresh URL every time a `FileRef` is serialised, 15 minutes is plenty. For SVG (the mock seed uses SVG sample photos and a logo may be SVG) add `Content-Security-Policy: sandbox` and `X-Content-Type-Options: nosniff`.
- **Generated documents are different:** some `FileRef.url` values point at authenticated PDF endpoints (for example `RentRevision.noticeDocument.url` is `/api/v1/rent-revisions/{id}/notice/pdf`). The frontend downloads those through the API client with the bearer token, so they need no signature. Keep `url` absolute here too.
- **Private storage.** Buckets are private, encrypted at rest, never public.

### 6.2 PDF documents

Use Puppeteer (proposal section 4.1) rendering HTML templates, one shared browser instance, small concurrency (2 to 4 pages), timeouts, `--no-sandbox` in Docker. Fonts must cover English only (single language at launch).

| Document | Endpoint | Content-Disposition filename | Contents |
| -------- | -------- | ---------------------------- | -------- |
| Invoice | `GET /invoices/{id}/pdf` | `invoice-<number>.pdf` | Header, tenant and unit, period, description, line items for maintenance invoices, amount, paid, balance, due date, bank details |
| Receipt | `GET /receipts/{id}/pdf` | `receipt-<number>.pdf` | Receipt number, received from, unit, amount, method, reference, allocations, date |
| Rent revision notice | `GET /rent-revisions/{id}/notice/pdf` | `rent-revision-<unitNo>.pdf` | Tenant, unit, effective date, current rent, new rent, increase percent |
| Inspection form and report | `GET /inspections/{id}/pdf` | `inspection-<unitNo>-<move_in or move_out>.pdf` | Printable move-in form or move-out report: unit, tenant, date, inspector, lines (item, expected, found, condition, remarks, deduction), photos, signatures, total deductions |
| Settlement statement | `GET /settlements/{id}/statement/pdf` | `settlement-<unitNo>.pdf` | Deposit held, each deduction, refund due or balance due, status, signatures |
| Reports | `GET /reports/<report>?format=pdf` | `<report>-<period>.pdf` | See 4.11 and 6.3 |

- Responses are `Content-Type: application/pdf` with `Content-Disposition: attachment; filename="..."`. Expose that header in CORS.
- **Logo on every PDF.** The mock stores `Property.logo` but never prints it. Fetch the logo from storage, embed it (base64 data URI) in the page header next to the property name, address, phone and email from `Property`. If there is no logo, print the name only. Use the same header and footer component for every document, "Rs. 125,000.00" money format and "02 Dec 2026" dates.
- **Document access:** invoices, receipts, notices, statements follow the same scoping as the JSON endpoints (TN own lease only, 403 otherwise).
- **Immutability:** generate from the stored record. Receipts and invoices must not change when settings change later. Optionally cache the rendered bytes keyed by (entity, updatedAt).
- Bulk work (monthly statements, mass sends) goes through the `documents` queue.

### 6.3 Excel and PDF exports

- `format=json` (default), `pdf` or `xlsx` on `GET /reports/tenant-statement`, `/income-expense`, `/profit-loss`, `/arrears`, `/occupancy`.
- Real `.xlsx` via ExcelJS: `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition: attachment; filename="<name>.xlsx"` (the frontend uses the header filename, so the mock's `.csv` becomes `.xlsx` with no frontend change).
- Money cells are numbers (`cents / 100`) with number format `"Rs. "#,##0.00`, dates are real date cells formatted `dd mmm yyyy`, bold header row, frozen header, sensible column widths, no merged cells (accountants filter and pivot these).
- Sheet layouts to match the mock CSVs (the mock rows are the minimum):

| Report | Filename | Columns |
| ------ | -------- | ------- |
| Tenant statement | `statement-<unitNo>.xlsx` | Date, Description, Debit, Credit, Balance (plus an opening and closing balance row) |
| Income and expense | `income-expense-<YYYY-MM>.xlsx` | Section, Item, Amount (income rows: Rent, Maintenance, Penalties, then one expense row per category, totals) |
| Profit and loss | `profit-loss-<year>.xlsx` | Month, Income, Expenses, Net (12 rows plus totals) |
| Arrears | `arrears-<YYYY-MM-DD>.xlsx` | Unit, Tenant, Current, 1-30, 31-60, 61+, Penalties, Total |
| Occupancy | `occupancy-<YYYY-MM-DD>.xlsx` | Block table (Block, Units, Occupied, Vacant, Maintenance, Occupancy %), blank row, then Unit table (Unit, Status, Type, Floor, Advertised rent) |

- 422 for an unknown `format`. Large exports stream, do not buffer a whole workbook for the statement of a long lease.

### 6.4 Signatures

- Drawn on a canvas on the phone, sent as `imageDataUrl` (PNG data URL, must start with `data:image/`), with `signerType` and `signerName` (min 2 characters, 422 "Enter the signer's name").
- Store the PNG in object storage as a `File`, return it as `Signature.image` (`FileRef`, signed URL). Store the signer type, name, `signedAt`, the real client IP (behind a proxy use `X-Forwarded-For` with a trusted proxy setting) and, recommended, the user agent and a SHA-256 of the image for evidence (D16).
- One signature per signer type per subject (inspection or settlement), second attempt is 409.
- Signatures appear on the inspection and settlement PDFs.

---

## 7. Notifications

One notification service for all channels: templates, per tenant channel preferences, retry on failure, delivery log (proposal section 9).

### 7.1 Channels and statuses

| Channel | Recipient value | Provider (proposed) | Notes |
| ------- | --------------- | ------------------- | ----- |
| `EMAIL` | `tenant.email` | Amazon SES or Resend | PDFs attached for receipts, notices, statements |
| `SMS` | `tenant.phone` | Local gateway (Dialog, Notify.lk) or Twilio | Keep bodies short |
| `WHATSAPP` | `tenant.whatsapp`, else `tenant.phone` | WhatsApp Business Cloud API (Meta) | Template messages need prior Meta approval, submit early, fall back to SMS or email |
| `IN_APP` | user email, with `userId` set (and `tenantId` for tenant logins) | none | Shown in the top bar bell and the notifications screen. Always on, tenants cannot switch it off |

Status lifecycle: `QUEUED` (row created when enqueued) to `SENT` (provider accepted, `sentAt` set) to `DELIVERED` (provider webhook) or `FAILED` (`failureReason` set, retried with backoff, 3 attempts), and `READ` for in app messages. The mock creates rows already `DELIVERED`, the real service must create `QUEUED` and update. Use a unique dedupe key per (event, related entity, channel, date) so a job retry never double sends.

### 7.2 Templates and variables

- A `NotificationTemplate` per `(event, channel)`: `name`, `subject`, `body`, `active`, `variables`, `updatedAt`. Seeded set is in section 9 (13 templates).
- A message is sent on **every channel that has an active template** for the event (EMAIL, SMS, WHATSAPP, IN_APP), minus the channels the tenant switched off (7.5). The mock hard codes the channels per event, which happens to match the seeded templates, do not copy the hard coding.
- Placeholders are `{{snake_case}}`, optional inner spaces allowed (`{{ tenant_name }}`). Unknown placeholders render as an **empty string**. Render email bodies HTML-escaped, SMS and WhatsApp as plain text.

| Placeholder | Meaning | Used by |
| ----------- | ------- | ------- |
| `tenant_name` | Tenant full name | all |
| `unit_no` | Unit number | all |
| `amount` | Reminders and overdue: invoice outstanding balance. Receipt: payment amount. Formatted "Rs. 125,000.00" | reminders, receipt |
| `due_date` | Invoice due date, "02 Dec 2026" | reminders, overdue |
| `invoice_no` | Invoice number | reminders, overdue |
| `effective_date` | Revision effective date | rent revision |
| `old_rent`, `new_rent` | Rent before and after, formatted | rent revision |
| `end_date` | Lease end date | lease expiry |
| `days` | Days until `end_date` | lease expiry |
| `receipt_no` | Receipt number | receipt |
| `status` | Job status in words, for example "completed" | maintenance update |
| `outcome` | `refund` or `balance due` | settlement statement |
| `refund` | Absolute settlement amount, formatted | settlement statement |

`NotificationTemplate.variables` lists the snake_case names found in the subject and body. Format every date placeholder for humans ("02 Dec 2026"), never ISO. The mock does this for any value that looks like `YYYY-MM-DD`, and previews and manual sends use the same renderer. Periods such as `2026-12` stay as they are.

- **Preview:** `POST /notification-templates/{id}/preview` takes the **unsaved** `{subject?, body?}` and returns `{subject, body}` rendered with sample data taken from an active tenant (their name, unit, open invoice, lease end), so the editor shows a live preview. `PATCH` stores `subject`, `body`, `active` and `updatedAt`, audits `UPDATE`.
- `POST /notifications/send` (SA, MG, AC): `{tenantId, channel, event, body?}`. 422 `errors.event` when no active template exists for that event and channel and no `body` override. Uses the tenant's current data for placeholders. A manual send respects the tenant's channel preferences (D10, decided): if the tenant switched the channel off, respond 422 with `errors.channel`, except email for a critical event (7.5), which is always allowed.

### 7.3 Events and reminder schedule

Events: `PAYMENT_REMINDER`, `PAYMENT_DUE_TODAY`, `OVERDUE_NOTICE`, `RENT_REVISION_NOTICE`, `LEASE_EXPIRY_90`, `LEASE_EXPIRY_60`, `LEASE_EXPIRY_30`, `RECEIPT_ISSUED`, `MONTHLY_STATEMENT`, `MAINTENANCE_UPDATE`, `SETTLEMENT_STATEMENT`. There is no invoice issued event. Do not add one without a contract change.

| Event | Triggered by |
| ----- | ------------ |
| `RECEIPT_ISSUED` | `POST /payments`, right after commit (not for `DEPOSIT_ADJUSTMENT`) |
| `RENT_REVISION_NOTICE` | Each rent revision (job or admin override) |
| `SETTLEMENT_STATEMENT` | Settlement completion |
| `MAINTENANCE_UPDATE` | A job with a tenant is completed (mock). Recommended: also on assignment and start, confirm with Dunith |
| `MONTHLY_STATEMENT` | Job `monthly-statements` |
| `LEASE_EXPIRY_90, 60, 30` | Job `lease-expiry-alerts` |
| `PAYMENT_REMINDER`, `PAYMENT_DUE_TODAY`, `OVERDUE_NOTICE` | Job `payment-reminders` |

**Reminder schedule** (`GET|PUT /settings/reminders`, `ReminderSchedule`, PUT is SA and MG, audited): defaults `daysBeforeDue 3`, `onDueDate true`, `overdueEveryDays 0`, `expiry90/60/30 true`. Validation: `daysBeforeDue` 0 to 30 (0 turns the early reminder off), `overdueEveryDays` 0 to 30 (0 sends the overdue notice once).

Daily `payment-reminders` logic, for each RENT invoice that is not void, has a balance, and whose lease is live. `offset = dueDate - today` in days:

```
if daysBeforeDue > 0 and offset == daysBeforeDue          -> PAYMENT_REMINDER
else if offset == 0 and onDueDate                         -> PAYMENT_DUE_TODAY
else overdueDay = -offset - 1
     if overdueDay >= 0 and (overdueDay == 0 or (overdueEveryDays > 0 and overdueDay % overdueEveryDays == 0))
                                                          -> OVERDUE_NOTICE
```

Example: due 05 Dec, `daysBeforeDue 3`, `overdueEveryDays 7`: reminder on 02 Dec, due today notice on 05 Dec, first overdue notice 06 Dec, then 13 Dec, 20 Dec and so on while a balance remains. A partly paid invoice keeps getting notices for the remaining balance (`amount` is the balance).

Lease expiry: ACTIVE leases only. When `endDate - today` equals exactly 90, 60 or 30 days and the matching switch is on, send the matching event (EMAIL in the seeded templates).

### 7.4 Who sees what

- `GET /notifications`: TN sees their own (`tenantId` equals theirs, all channels). Staff see everything, or with `mine=true` only `IN_APP` rows with `userId` equal to the caller (the bell). Filters: `channel`, `status`, `event`, `tenantId`, `unreadOnly`, `search` (subject, body, recipient). Default sort `-createdAt`.
- The bell's unread count is `GET /notifications?channel=IN_APP&mine=true&unreadOnly=true` and reading `total` with `pageSize=1`. MT and TN only ever see their own alerts.
- `POST /notifications/read-all?mine=` marks the caller's visible unread `IN_APP` notifications read. `POST /notifications/{id}/read` sets `readAt` and status `READ` (idempotent), a tenant reading someone else's is 403. Recommended: staff may only read their own in-app rows.
- Which events create **staff** in-app alerts is not defined by the contract, see D9. The mock seeds a few per role.

### 7.5 Tenant channel preferences

- `GET /me/notification-preferences` (TN) returns `{ email, sms, whatsapp }`, **all true by default** (no row means all on). `PUT` stores all three. In app is always on and not listed.
- The sender **skips a switched off channel** for that tenant when sending automated notifications (reminders, receipts, notices). A skipped channel creates no row.
- **Critical notices (D10, decided 2026-12-04):** `OVERDUE_NOTICE`, `RENT_REVISION_NOTICE` and `SETTLEMENT_STATEMENT` are always sent by **email** even when the tenant switched email off. Their other channels (SMS, WHATSAPP) still respect the preferences. The tenant profile screen says: "Important notices about overdue rent, rent changes and your deposit are always sent by email." The mock enforces this in `channelAllowed` (`CRITICAL_EVENTS` in `mocks/domain/db.ts`), for automated and manual sends alike.
- Staff can edit tenant contact details (`PATCH /tenants/{id}`), tenants can edit only `phone`, `email` and `whatsapp` themselves (`PATCH /me/tenant`, 422 on invalid values).

---

## 8. Suggested Prisma schema outline

Derived from `types.ts`. Read it as an outline, not a finished schema: several fields share a line here for brevity, put one field per line in the real file (Prisma requires it) and add the relations and `@relation` names it needs. Conventions: UUID ids, money `Decimal @db.Decimal(12, 2)` converted with `toCents` and `fromCents` (2.1), rates `Int` bps, dates `@db.Date`, timestamps `DateTime` (timestamptz), JSON for audit before and after.

**Enums:** one Prisma enum per exported list in `types.ts` with identical names and spelling: `Role` (ROLES), `UserStatus`, `UnitStatus` (VACANT, OCCUPIED, MOVING_OUT, MAINTENANCE), `UnitType`, `TenantStatus`, `IdType`, `LeaseStatus`, `InvoiceType`, `InvoiceStatus`, `PaymentMethod`, `AllocationTarget`, `PaymentStatus`, `ReversalReasonType`, `ReceiptStatus`, `LedgerEntryType` (adds CREDIT_APPLIED), `PenaltyStatus`, `MaintenanceStatus`, `MaintenancePriority`, `CostLineType`, `InventoryCategory`, `ItemCondition`, `InspectionType`, `InspectionStatus`, `SignerType`, `SignatureSubject`, `SettlementStatus`, `NotificationChannel`, `NotificationStatus`, `NotificationEvent`, `AuditAction` (adds REVERSE).

```prisma
generator client { provider = "prisma-client-js" }
datasource db { provider = "postgresql" url = env("DATABASE_URL") }

// ---------- Auth, users, audit ----------
model User {
  id           String     @id @default(uuid())
  name         String
  email        String     @unique            // store lower case
  phone        String?
  passwordHash String
  role         Role
  status       UserStatus @default(ACTIVE)
  tenantId     String?    @unique            // required when role = TENANT
  tenant       Tenant?    @relation(fields: [tenantId], references: [id])
  lastLoginAt  DateTime?
  createdAt    DateTime   @default(now())
  refreshTokens RefreshToken[]
  @@index([role, status])
}
model RefreshToken {
  id         String    @id @default(uuid())
  userId     String
  user       User      @relation(fields: [userId], references: [id])
  familyId   String                          // rotation and reuse detection
  tokenHash  String    @unique
  expiresAt  DateTime
  revokedAt  DateTime?
  createdAt  DateTime  @default(now())
  @@index([userId])
}
model PasswordResetToken {                   // reset links (1 hour) and invite links (7 days)
  id String @id @default(uuid())  userId String  kind String           // "RESET" or "INVITE"
  tokenHash String @unique
  expiresAt DateTime  usedAt DateTime?  createdAt DateTime @default(now())
}
model RoleRecord {                           // GET /roles
  id String @id @default(uuid())  code Role @unique  name String  description String
  permissions String[]
}
model AuditLog {                             // append only, no update or delete grants
  id        String      @id @default(uuid())
  userId    String?     userName String?
  action    AuditAction
  entity    String      entityId String?
  before    Json?       after Json?
  ip        String      userAgent String?
  createdAt DateTime    @default(now())
  @@index([entity, entityId]) @@index([userId, createdAt]) @@index([createdAt])
}

// ---------- Settings (single row each) ----------
model BillingSettings {
  id Int @id @default(1)
  billingDay Int  penaltyRateBps Int  penaltyGraceDays Int
  penaltyCapPct Int?  rentIncreaseBps Int
}
model ReminderSchedule {
  id Int @id @default(1)
  daysBeforeDue Int  onDueDate Boolean  overdueEveryDays Int
  expiry90 Boolean  expiry60 Boolean  expiry30 Boolean
}

// ---------- Files ----------
model File {
  id String @id @default(uuid())  name String  contentType String  sizeBytes Int
  storageKey String @unique  uploadedById String?  sha256 String?  createdAt DateTime @default(now())
}

// ---------- Property, units ----------
model Property {
  id String @id @default(uuid())
  name String  address String  city String  district String
  contactPhone String  contactEmail String
  logoFileId String?                          // -> File
  bankName String?  bankAccountName String?  bankAccountNumber String?  bankBranch String?
  units Unit[]
}
model Unit {
  id String @id @default(uuid())
  propertyId String  property Property @relation(fields: [propertyId], references: [id])
  unitNo String  type UnitType  floor Int  sizeSqft Int  bedrooms Int
  status UnitStatus @default(VACANT)
  baseRentCents Decimal @db.Decimal(12, 2)    // column name baseRent, API field baseRentCents
  @@unique([propertyId, unitNo])               // case insensitive: use a lower(unitNo) unique index in raw SQL
  @@index([status])
}

// ---------- Tenants, leases ----------
model Tenant {
  id String @id @default(uuid())
  fullName String  idType IdType  idNumber String @unique
  phone String  email String  whatsapp String?  address String?
  emergencyName String  emergencyPhone String  emergencyRelationship String
  status TenantStatus @default(PROSPECT)
  createdAt DateTime @default(now())
  user User?
  prefs NotificationPreference?
  @@index([status])
}
model NotificationPreference { tenantId String @id  email Boolean @default(true)  sms Boolean @default(true)  whatsapp Boolean @default(true) }
model Lease {
  id String @id @default(uuid())
  unitId String  tenantId String
  startDate DateTime @db.Date  endDate DateTime @db.Date
  monthlyRent Decimal @db.Decimal(12, 2)  initialRent Decimal @db.Decimal(12, 2)  deposit Decimal @db.Decimal(12, 2)
  dueDay Int  status LeaseStatus @default(ACTIVE)
  nextRevisionDate DateTime @db.Date  rentIncreaseBps Int?
  moveOutDate DateTime? @db.Date
  createdAt DateTime @default(now())
  // raw SQL: CREATE UNIQUE INDEX one_live_lease_per_unit ON "Lease"("unitId")
  //          WHERE status IN ('ACTIVE','MOVE_OUT','EXPIRED');
  @@index([tenantId]) @@index([status, endDate])
}
model AgreementDocument {
  id String @id @default(uuid())  leaseId String  version Int  fileId String  notes String?
  uploadedById String  uploadedAt DateTime @default(now())
  @@unique([leaseId, version])
}
model RentRevision {
  id String @id @default(uuid())  leaseId String
  effectiveDate DateTime @db.Date  oldRent Decimal @db.Decimal(12, 2)  newRent Decimal @db.Decimal(12, 2)  rateBps Int
  noticeFileId String?  noticeSentAt DateTime?  createdAt DateTime @default(now())
  @@unique([leaseId, effectiveDate])
}

// ---------- Billing ----------
model Invoice {
  id String @id @default(uuid())  number String @unique
  leaseId String  type InvoiceType  period String?  description String
  amount Decimal @db.Decimal(12, 2)
  paid Decimal @default(0) @db.Decimal(12, 2)   // sum of allocations, updated in the payment transaction
  issueDate DateTime @db.Date  dueDate DateTime @db.Date
  status InvoiceStatus  sentAt DateTime?  maintenanceJobId String?
  lines InvoiceLine[]
  // raw SQL: CREATE UNIQUE INDEX one_rent_invoice_per_period ON "Invoice"("leaseId","period")
  //          WHERE type = 'RENT' AND status <> 'VOID';
  @@index([leaseId, status]) @@index([dueDate, status]) @@index([period])
}
model InvoiceLine {                              // snapshot of job cost lines
  id String @id @default(uuid())  invoiceId String  invoice Invoice @relation(fields: [invoiceId], references: [id])
  type CostLineType  description String  quantity Decimal @db.Decimal(10, 2)
  unitCost Decimal @db.Decimal(12, 2)  total Decimal @db.Decimal(12, 2)
}
model Payment {
  id String @id @default(uuid())  leaseId String
  amount Decimal @db.Decimal(12, 2)  method PaymentMethod  reference String?
  paidAt DateTime  recordedById String  unallocated Decimal @db.Decimal(12, 2)
  status PaymentStatus @default(POSTED)         // POSTED or REVERSED
  reversedAt DateTime?  reversedById String?  reverseReason String?  reverseReasonType ReversalReasonType?   // MISTAKE, CHEQUE_BOUNCED, OTHER
  allocations PaymentAllocation[]  receipt Receipt?
  @@index([leaseId, paidAt]) @@index([paidAt])
}
model PaymentAllocation {
  id String @id @default(uuid())  paymentId String  payment Payment @relation(fields: [paymentId], references: [id])
  targetType AllocationTarget  invoiceId String?  penaltyId String?  targetLabel String
  amount Decimal @db.Decimal(12, 2)
  creditApplied Boolean @default(false)         // true: earlier account credit applied to a new invoice (4.5)
  @@index([invoiceId]) @@index([penaltyId])
}
model Receipt {
  id String @id @default(uuid())  number String @unique  paymentId String @unique  payment Payment @relation(fields: [paymentId], references: [id])
  issuedAt DateTime
  status ReceiptStatus @default(ISSUED)         // ISSUED or REVERSED, the number is never reused
}
model LedgerEntry {                              // append only
  id String @id @default(uuid())  seq BigInt @default(autoincrement())
  leaseId String  type LedgerEntryType
  debit Decimal @default(0) @db.Decimal(12, 2)  credit Decimal @default(0) @db.Decimal(12, 2)
  balanceAfter Decimal @db.Decimal(12, 2)  description String
  sourceType String  sourceId String  createdAt DateTime @default(now())
  @@index([leaseId, seq])
}
model Penalty {
  id String @id @default(uuid())  leaseId String  invoiceId String
  date DateTime @db.Date  overdueBase Decimal @db.Decimal(12, 2)  rateBps Int
  amount Decimal @db.Decimal(12, 2)  paid Decimal @default(0) @db.Decimal(12, 2)  status PenaltyStatus @default(ACCRUED)
  waivedById String?  waiveReason String?  waivedAt DateTime?
  @@unique([invoiceId, date])                    // idempotency key for the daily job
  @@index([leaseId, status])
}
model DocumentSequence { key String @id  value Int }   // "INV-2026", "RCT-2026", "MJ-2026"

// ---------- Maintenance, expenses ----------
model MaintenanceJob {
  id String @id @default(uuid())  number String @unique
  unitId String  leaseId String?  title String  description String
  priority MaintenancePriority  status MaintenanceStatus @default(REQUESTED)
  chargeableToTenant Boolean @default(false)
  assignedToId String?  requestedById String?  invoiceId String?
  reportedAt DateTime @default(now())  completedAt DateTime?
  costLines CostLine[]  photos MaintenanceJobPhoto[]
  @@index([status, priority]) @@index([assignedToId])
}
model CostLine {
  id String @id @default(uuid())  jobId String  job MaintenanceJob @relation(fields: [jobId], references: [id])
  type CostLineType  description String  quantity Decimal @db.Decimal(10, 2)
  unitCost Decimal @db.Decimal(12, 2)  total Decimal @db.Decimal(12, 2)
}
model MaintenanceJobPhoto { id String @id @default(uuid())  jobId String  job MaintenanceJob @relation(fields: [jobId], references: [id])  fileId String  createdAt DateTime @default(now()) }
model ExpenseCategory { id String @id @default(uuid())  name String @unique  recurringDefault Boolean @default(false) }
model Expense {
  id String @id @default(uuid())  categoryId String  amount Decimal @db.Decimal(12, 2)
  date DateTime @db.Date  vendor String  description String  recurring Boolean @default(false)
  receiptFileId String?  createdById String
  recurringKey String? @unique                    // "<categoryId>|<vendor>|<YYYY-MM>" for job posted copies
  @@index([date]) @@index([categoryId, vendor, date])
}

// ---------- Inventory, inspections, settlements ----------
model InventoryItem {
  id String @id @default(uuid())  unitId String  category InventoryCategory  name String
  quantity Int  condition ItemCondition  remarks String?  replacementCost Decimal @db.Decimal(12, 2)
  photos InventoryItemPhoto[]
  @@index([unitId])
}
model InventoryItemPhoto { id String @id @default(uuid())  itemId String  item InventoryItem @relation(fields: [itemId], references: [id])  fileId String  createdAt DateTime @default(now()) }
model Inspection {
  id String @id @default(uuid())  leaseId String  unitId String  type InspectionType  date DateTime @db.Date
  inspectorId String  status InspectionStatus  notes String?  totalDeduction Decimal @default(0) @db.Decimal(12, 2)
  lines InspectionLine[]
  @@index([leaseId, type])
}
model InspectionLine {
  id String @id @default(uuid())  inspectionId String  inspection Inspection @relation(fields: [inspectionId], references: [id])
  itemId String  itemName String  category InventoryCategory
  quantityExpected Int  quantityFound Int  condition ItemCondition  remarks String?
  deduction Decimal @default(0) @db.Decimal(12, 2)
  replacementCost Decimal @db.Decimal(12, 2)      // snapshot at creation
  photos InspectionLinePhoto[]
}
model InspectionLinePhoto { id String @id @default(uuid())  lineId String  line InspectionLine @relation(fields: [lineId], references: [id])  fileId String  createdAt DateTime @default(now()) }
model Signature {
  id String @id @default(uuid())  subjectType SignatureSubject  subjectId String  signerType SignerType
  signerName String  fileId String  signedAt DateTime @default(now())  ip String  userAgent String?  sha256 String?
  @@unique([subjectType, subjectId, signerType])
}
model DepositSettlement {
  id String @id @default(uuid())  leaseId String @unique
  deposit Decimal @db.Decimal(12, 2)  outstandingRent Decimal @db.Decimal(12, 2)  penalties Decimal @db.Decimal(12, 2)
  maintenance Decimal @db.Decimal(12, 2)  damages Decimal @db.Decimal(12, 2)  refund Decimal @db.Decimal(12, 2)   // may be negative
  status SettlementStatus @default(DRAFT)  moveOutInspectionId String?
  approvedById String?  approvedAt DateTime?  completedAt DateTime?  createdAt DateTime @default(now())
}

// ---------- Notifications and jobs ----------
model NotificationTemplate {
  id String @id @default(uuid())  event NotificationEvent  channel NotificationChannel
  name String  subject String  body String  active Boolean @default(true)  updatedAt DateTime @updatedAt
  @@unique([event, channel])
}
model Notification {
  id String @id @default(uuid())  channel NotificationChannel  event NotificationEvent
  tenantId String?  userId String?  recipient String  subject String  body String
  status NotificationStatus @default(QUEUED)  failureReason String?
  relatedType String?  relatedId String?  dedupeKey String? @unique
  createdAt DateTime @default(now())  sentAt DateTime?  readAt DateTime?
  @@index([tenantId, createdAt]) @@index([userId, channel, readAt])
}
model JobRun {
  id String @id @default(uuid())  name String  runDate DateTime @db.Date
  status String  counts Json?  error String?  startedAt DateTime @default(now())  finishedAt DateTime?
  @@unique([name, runDate])
}
```

Notes on what is **derived, not stored** (compute from joins or sync jobs): `unitNo`, `tenantName`, `invoiceNumber`, `currentLeaseId`, `currentTenantName`, `currentUnitNo`, `totalUnits`, `daysToExpiry`, `balanceCents`, `allocatedCents`, `MaintenanceJob.totalCostCents` (or keep a maintained column), `Invoice.status` (stored and refreshed by payments and `sync-statuses`, or computed in SQL, pick one and test it), `Property.totalUnits`. Enforce append only on `LedgerEntry` and `AuditLog` by revoking UPDATE and DELETE for the app role or with a trigger. Add the partial unique indexes shown in comments in a raw SQL migration (Prisma cannot express them).

---

## 9. Seed data spec

The seed must reproduce the demo the frontend was built against, so the screens, the Playwright tests and demos behave the same. Mock source: `frontend/src/mocks/seed/` (`build.ts`, `people.ts`, `catalog.ts`, `inventory.ts`). Numbers below are from the mock built for 2026-12-04. Counts that depend on the current date drift by a few rows, identities and structure do not.

**Guard:** the seed refuses to run when `NODE_ENV=production`. Re-seeding wipes and rebuilds (`pnpm seed:reset`), because the Playwright tests mutate data.

### 9.1 Demo logins (all passwords from `SEED_PASSWORD`)

| Email | Name | Role | Phone | Notes |
| ----- | ---- | ---- | ----- | ----- |
| `admin@rms.lk` | Nimal Perera | SUPER_ADMIN | +94 77 312 4401 | |
| `manager@rms.lk` | Sanduni Fernando | MANAGER | +94 71 450 2290 | |
| `accountant@rms.lk` | Kasun Jayasuriya | ACCOUNTANT | +94 76 884 1120 | |
| `maintenance@rms.lk` | Ruwan Silva | MAINTENANCE | +94 70 221 9087 | Assignable staff |
| `chaminda@rms.lk` | Chaminda Rathnayake | MAINTENANCE | +94 78 660 3315 | Assignable staff |
| `harini@rms.lk` | Harini Abeywickrama | MANAGER | +94 72 905 6643 | |
| `tenant@rms.lk` | Dilani Wickramasinghe | TENANT | tenant's phone | **Demo tenant 1, all paid up** |
| `tenant2@rms.lk` | Hasini Karunaratne | TENANT | tenant's phone | **Demo tenant 2, owes rent** |

All users ACTIVE, `lastLoginAt` within the last few days, `createdAt` 10 to 18 months ago.

**Demo tenant 1: `tenant@rms.lk`** (the Playwright test expects the heading "Good morning/afternoon/evening, Dilani" and the text "Balance due"):

- Dilani Wickramasinghe, tenant index 0, NIC, unit **B-404**, lease ACTIVE from the 1st of the month 14 months ago for 24 months (at 2026-12-04: 2025-10-01 to 2027-09-30), `dueDay 1`, rent Rs. 205,700.00 after one 10% revision (was Rs. 187,000.00), deposit Rs. 374,000.00.
- Balance zero, no overdue invoices, no penalties.
- Move-in inspection COMPLETED with **only the manager's signature** (waiting on the tenant, so the Sign screen has work).
- Two maintenance jobs: one completed fix about 75 days ago, one open request raised by the tenant (so the portal Requests screen has both).
- In-app alerts seeded, two unread.

**Demo tenant 2: `tenant2@rms.lk`** (the settlement Playwright test opens unit **A-304** under "Moving out"):

- Hasini Karunaratne, tenant index 8, unit **A-304**, lease status MOVE_OUT, started 2026-07-08, `dueDay 7`, rent Rs. 186,000.00, deposit Rs. 558,000.00, move-out date 5 days after the seed date (2026-12-09 when seeded on 2026-12-04), move-out inspection dated the seed date.
- DELINQUENT: unpaid invoices from two periods back (2 overdue rent invoices, 3 unpaid in total, Rs. 558,000.00 outstanding), about 94 accrued penalty rows.
- Move-out inspection COMPLETED and signed by **both** sides.
- Settlement DRAFT (refund minus Rs. 158,100.00, a balance due), signed **only by the manager**, so the tenant signature screen and the "Approve and close lease" flow both work.

### 9.2 Reference data

| Item | Seed |
| ---- | ---- |
| Property | Lakeview Residencies, 48/2 Kotte Road, Rajagiriya, Sri Jayawardenepura Kotte, district Colombo, phone +94 11 288 0044, `office@lakeview-residencies.lk`, no logo. Bank: Commercial Bank of Ceylon, account name "Lakeview Residencies (Pvt) Ltd", number 8001234567, branch Colombo 07 |
| `BillingSettings` | `billingDay 25`, `penaltyRateBps 100`, `penaltyGraceDays 5`, `penaltyCapPct 30`, `rentIncreaseBps 1000` |
| `ReminderSchedule` | `daysBeforeDue 3`, `onDueDate true`, `overdueEveryDays 0`, `expiry90 true`, `expiry60 true`, `expiry30 true` |
| Expense categories | Common Area Maintenance (recurring default true), Taxes (false), Salaries (true), Utilities (true), Security (true), Cleaning (true), Repairs (false), Other (false) |
| Notification templates | 13 active templates, copy `TEMPLATE_DEFS` in `frontend/src/mocks/seed/catalog.ts` verbatim (bodies included): PAYMENT_REMINDER SMS and WHATSAPP, PAYMENT_DUE_TODAY SMS, OVERDUE_NOTICE EMAIL and SMS, RENT_REVISION_NOTICE EMAIL, LEASE_EXPIRY_90, 60 and 30 EMAIL, RECEIPT_ISSUED EMAIL, MONTHLY_STATEMENT EMAIL, MAINTENANCE_UPDATE SMS, SETTLEMENT_STATEMENT EMAIL. Add IN_APP templates if D9 says so |
| Roles | 5 `RoleRecord` rows with the permission lists below |

Seeded role permissions (`ROLE_DEFS` in `catalog.ts`):

| Role | Name and description | Permissions |
| ---- | -------------------- | ----------- |
| SUPER_ADMIN | Super Admin: full access including users, settings, penalty waivers and approvals | `users:manage settings:manage tenants:write leases:write invoices:write payments:write penalties:waive maintenance:write expenses:write reports:read inventory:write inspections:write settlements:approve audit:read` |
| MANAGER | Manager: runs daily operations | `tenants:write leases:write invoices:read payments:read maintenance:write expenses:read reports:read inventory:write inspections:write settlements:approve` |
| ACCOUNTANT | Accountant: billing, payments, expenses and financial reports, read only on tenants and leases | `tenants:read leases:read invoices:write payments:write expenses:write reports:read maintenance:read inventory:read settlements:complete` |
| MAINTENANCE | Maintenance: works on assigned jobs, updates inventory and inspections | `maintenance:update-assigned inventory:update inspections:update units:read` |
| TENANT | Tenant: own lease, invoices, receipts and requests, signs inspections and settlements | `own:leases:read own:invoices:read own:payments:read own:maintenance:request own:inspections:sign own:settlements:sign` |

### 9.3 Units and inventory

- **40 units**, two blocks (A, B), floors 1 to 5, four units per floor: `unitNo = <block>-<floor>0<position 1..4>` (`A-101` to `A-104`, `A-201` ... `B-504`).

| Position | Type | Bedrooms | Size (sqft, plus random -20 to +40) | Base rent (Rs.) |
| -------- | ---- | -------- | ------------------------------------ | --------------- |
| 1 | STUDIO | 1 | 430 | 55,000 |
| 2 | ONE_BED | 1 | 620 | 85,000 |
| 3 | TWO_BED | 2 | 890 | 125,000 |
| 4 | THREE_BED | 3 | 1,240 | 175,000 |

  `baseRentCents = (base + (floor - 1) x 2,500) x 100`.
- **Status at seed time:** 26 OCCUPIED, 3 MOVING_OUT (A-103, A-304, B-303, the leases in MOVE_OUT), 8 VACANT, 3 MAINTENANCE (A-502, B-104, B-504). The three MAINTENANCE units each have a large refurbishment job (bathroom refurbishment, water seepage repair and repaint, rewiring and AC replacement).
- **Inventory** per unit (13 to 16 items, 590 in total): Main door key x3, Mailbox key x1, Ceiling fan (beds + 1), LED light fittings (4 + 2 x beds), Curtain rods and rings (beds + 1), Kitchen sink with tap, Bathroom set (2 if two or more bedrooms else 1), Water heater (geyser), Refrigerator, Gas cooker with regulator, Air conditioner (split) x beds, Bed with mattress x beds, Wardrobe x beds, plus Sofa set (3+1+1) for non studios and Dining table with chairs and Washing machine for two or more bedrooms. Replacement costs in Rs.: key 1,500, mailbox key 500, fan 14,000, LED 2,500, curtain rods 6,000, sink 28,000, bathroom set 85,000, geyser 45,000, fridge 120,000, cooker 38,000, AC 165,000, bed 95,000, wardrobe 70,000, sofa 150,000, dining 110,000, washing machine 95,000. Conditions NEW 25%, GOOD 55%, FAIR 15%, POOR 5%, with a remark on FAIR and POOR items. Categories: KEY, FIXTURE, FITTING, APPLIANCE, FURNITURE.

### 9.4 Tenants, leases, history

- **32 tenants:** indexes 0 to 28 hold a live lease, 29 and 30 are FORMER (settled and moved out), 31 is a PROSPECT without a lease. Index 0 is demo tenant 1, index 8 is demo tenant 2. Names in order:

| # | Name | # | Name | # | Name | # | Name |
| - | ---- | - | ---- | - | ---- | - | ---- |
| 0 | Dilani Wickramasinghe | 8 | Hasini Karunaratne | 16 | Vimalan Rajendran | 24 | Menaka Liyanage |
| 1 | Nuwan Gunawardena | 9 | Ruwan Pathirana | 17 | Mohamed Fazil Hameed | 25 | Gayan Bandara |
| 2 | Chamari Jayasekara | 10 | Nilanthi Samarasinghe | 18 | Fathima Rizna Cader | 26 | Tharushi Weerakoon |
| 3 | Thilina Abeysinghe | 11 | Dinesh Wijesekara | 19 | Imran Mohideen | 27 | Priyanka Sharma (passport) |
| 4 | Sachini Dissanayake | 12 | Kumar Selvarajah | 20 | Nusrath Jaleel | 28 | Aiko Tanaka (passport) |
| 5 | Lakmal Ranasinghe | 13 | Priya Nadarajah | 21 | Shanaka De Silva | 29 | Daniel Whitfield (passport, former) |
| 6 | Ishara Madushani Perera | 14 | Arun Thiyagarajah | 22 | Roshani Fernando | 30 | Kavindi Amarasinghe (former) |
| 7 | Pradeep Kumara Herath | 15 | Anjali Sivakumar | 23 | Damith Jayaratne | 31 | Sahan Edirisinghe (prospect) |

  Others use NIC (old 9 digit plus V, or new 12 digit), a Sri Lankan mobile `+94 7x xxx xxxx`, an email `first.last@gmail.com` style, WhatsApp equal to the phone for about 75%, an address (not for passport holders), and an emergency contact with a relationship (Spouse, Mother, Father, Brother, Sister, Friend). Demo tenant 1's email is `tenant@rms.lk`.
- **31 leases** (tenants 0 to 30): at seed time 26 ACTIVE, 3 MOVE_OUT, 2 CLOSED. Rent is the unit base rent within plus or minus 5%, rounded to Rs. 500, deposit is 2, 3, 3, 3 or 4 months of rent, `dueDay` one of 1, 5, 7, 10, 15. Lease terms 12 or 24 months with end dates spread from 8 to 640 days ahead, so some expire within 30, 60 and 90 days. Each lease has a signed agreement (v1) and an addendum v2 when older than a year (39 agreements).
- **Special leases:**

| Tenant # | Unit | State |
| -------- | ---- | ----- |
| 0 | B-404 | Demo tenant 1 (above) |
| 8 | A-304 | Demo tenant 2, MOVE_OUT, DRAFT settlement (above) |
| 22 | A-103 | MOVE_OUT 14 days ago, settlement APPROVED (not completed), refund Rs. 45,802.50 |
| 25 | B-303 | MOVE_OUT, move-out inspection still IN_PROGRESS, **no settlement yet** |
| 29 | A-501 | CLOSED, settlement COMPLETED, refund Rs. 128,000.00 |
| 30 | B-102 | CLOSED, settlement COMPLETED, balance due Rs. 293,405.00 |
| 7 | | 24 month lease whose first anniversary is 10 days away, so the Rent revisions screen has an upcoming revision |
| 5 | | Per lease override `rentIncreaseBps 800` |

- **History replay.** Build 12 months of history by running the real services day by day with an injected clock (as the mock does), not by inserting rows, so ledgers, penalties and statuses are consistent. Per day: on the billing day generate next month's invoices, then apply each lease's payment profile, then accrue penalties, revisions and reminders. Month start posts expenses.

| Profile | Tenants | Behaviour |
| ------- | ------- | --------- |
| PUNCTUAL | the rest | Pays 0 to 3 days before due (8% of invoices late) |
| LATE | 2, 6, 9, 14, 20, 24, 26 | Pays 2 to 18 days after due |
| PARTIAL | 4, 11, 17 | Pays 55 to 70% (rounded down to Rs. 1,000) 0 to 4 days after due, the rest 12 to 24 days after due |
| DELINQUENT | 8, 13, 19, 22, 30 | Pays like LATE until a given period, then stops paying (tenant 8 from two periods back, 22 from its move-out month, 30 from two periods before move-out, 13 and 19 from last period) |

  Payments are recorded by the accountant account at a random working hour (09:00 to 16:59). Payment method per tenant: mostly BANK_TRANSFER, some CASH, CHEQUE, CARD (75% of a tenant's payments use their own method, the rest BANK_TRANSFER). A clearing payment for a delinquent tenant uses MANUAL allocation.
- **Revisions:** 8 historic RentRevision rows from anniversaries before and inside the window, each exactly `old + round(old x rate)`.

### 9.5 Operations data (counts at 2026-12-04)

| Data | Count and shape |
| ---- | --------------- |
| Rent invoices | about 294: 268 PAID, 9 OVERDUE, 17 SENT, plus 4 PAID maintenance invoices. 12 or more distinct periods |
| Payments and receipts | about 269 payments, 267 receipts (the 2 completed settlements add DEPOSIT_ADJUSTMENT payments without receipts) |
| Penalties | about 762 rows with the default grace 5 and cap 30%: 642 PAID, 118 ACCRUED, 2 WAIVED (waived with a reason by the admin) |
| Ledger | about 1,334 rows, balances consistent with invoices, payments, penalties |
| Maintenance jobs | 29: 21 COMPLETED, 3 IN_PROGRESS, 1 APPROVED, 3 REQUESTED, 1 CANCELLED. 20 routine jobs from 10 templates (leaking tap, AC not cooling, water heater, blocked drain, electrical short, door lock, repaint, ceiling fan, intercom, gas regulator), 4 chargeable tenant damage jobs that were invoiced (broken mirror, wardrobe door, drain misuse, cooker glass top), tenant raised requests, 3 refurbishment jobs on the MAINTENANCE units. Each completed job has a labour line and a material line |
| Expenses | about 81: each month Salaries (Rs. 385,000 over 6 months ago, 410,000 since), Security 210,000, Cleaning 95,000, Utilities 152,000 to 191,000, Common Area Maintenance 48,000 to 60,000, all `recurring true` and sometimes with a receipt file, plus Taxes (Rs. 240,000 quarterly rates on the 15th of Mar, Jun, Sep and Dec, not recurring), Other (one annual building insurance premium of Rs. 480,000 about 8 months ago), plus "Repairs" expenses from non chargeable completed jobs |
| Inspections | 17: move-in for tenants 0, 1, 3, 7, 10, 12, 15, 18, 22, 25, 29, 30 (completed and signed, except tenant 0), move-outs for 29, 30, 22, 8 and 25 with damaged or missing items (wardrobe, curtain rods, fridge seal, keys, AC) and sample photos |
| Settlements | 4 as in the table above |
| Notifications | about 318 delivered rows from the last 75 days, produced by the same reminder, receipt and revision logic, plus in-app alerts for each demo login (staff and both tenants, tenant ones carry `tenantId` and `userId`) |
| Audit log | a few dozen rows (logins, waivers, approvals) |

Expected dashboard at seed: 40 units, 29 occupied including 3 moving out (73%), 8 vacant, 3 under maintenance, a few overdue tenants, leases expiring within 30, 60 and 90 days, open maintenance jobs, 12 months of charts.

Exact random values need not match the mock (its generator is a seeded PRNG with seed 20261202, you cannot reproduce it bit for bit). **Identities, structure, relationships and the rules above must match.** The Playwright smoke tests depend on: the 8 logins with the seed password, tenant 1's name and a non zero rent line, unit A-304 under "Moving out" with a DRAFT settlement signed by the manager only, and the Record Payment flow finding a lease with a "Unit ... rent" outstanding item.

---

## 10. Decisions still needed

Rows marked **DECIDED by Dunith** are settled, build exactly what the row says (the frontend and mocks already do). For the rest, use the recommended default until the named person answers, then record the outcome in `docs/backend-notes.md`. "Who decides" is the person who owns the answer, not who types the code.

| ID | Question | Options | Recommended | Who decides |
| -- | -------- | ------- | ----------- | ----------- |
| D1 | After an anniversary, which invoice is the first at the new rent? The mock applies the new rent to invoices generated after the revision runs, so a Dec 1 anniversary leaves the December invoice (issued 25 Nov) at the old rent | A: invoices generated after the revision (mock). B: any invoice for a period starting on or after `effectiveDate`, looked up from rent history | **DECIDED by Dunith, 2026-12-04:** option B in effect. The new rent applies from the FIRST invoice due on or after the anniversary (rent in effect on the invoice `dueDate`). A December anniversary on or before the due date means the December invoice, created 25 Nov, is already at the new rent. Details in 4.2. Mock fixed, unit tests added | Dunith (decided) |
| D2 | [FE notes] Penalty rules: simple or compounding, grace days, cap (open in proposal 14.2) | Simple or compounding. Grace 0 or more days. Cap or none | **DECIDED by Dunith, 2026-12-04:** grace 5 days (day 5 free, first penalty day 6), 1% per day, simple only (never on penalties, unpaid rent only, no compounding setting), cap 30% of the invoice amount per invoice. Seeded as the `BillingSettings` defaults, still editable in Rates and Rules. Details in 4.3 | Dunith (decided) |
| D3 | [FE notes] What happens to overpayment credit | A: stays as account credit, staff handle it manually (mock). B: auto apply to the next invoices when they are issued (new allocation rows against the original payment, `unallocatedCents` shrinks). C: refund only | **DECIDED by Dunith, 2026-12-04:** option B, auto apply. Credit is applied to the next invoice when it is generated, oldest payment first, shown as a "Credit applied" line on the invoice and a `CREDIT_APPLIED` ledger row. Details in 4.5 | Dunith (decided) |
| D4 | First and last month: prorate by days, or bill the full month? And who creates the first invoice for a lease started after the billing day | A: no proration, full month, staff run `POST /invoices/generate` (mock). B: daily proration. C: auto create the first invoice on lease creation | A for v1, as the contract has no proration fields | Client |
| D5 | 403 or 404 when a tenant requests another tenant's record | 403 (contract and frontend). 404 (hides existence) | 403, ids are unguessable UUIDs | Dunith and Dasun |
| D6 | Do `RoleRecord.permissions` drive enforcement? | A: static role guards per endpoint from the matrix, permissions are informational. B: guards read the permission strings | A for v1, keep permissions editable and seeded. Move to B only if the client needs custom roles | Dasun and Dunith |
| D7 | How does a new user get a password? `CreateUserRequest` has no password, and the frontend has no reset page (only `/forgot-password`) | A: email an invite with a single-use set-password link. B: generate a temp password shown once | **DECIDED by Dunith, 2026-12-04:** option A. An admin creating a user triggers an invite email with a single use set password link (`POST /auth/set-password`, 7 days). The frontend has `/reset-password` (forgot password link) and `/set-password` (invite link). New endpoint in 2.4 and 3.1 | Dunith (decided) |
| D8 | Is a `DEPOSIT_ADJUSTMENT` cash? The mock counts it in the income report but not in dashboard collections | Include in income. Exclude everywhere | Exclude everywhere, income and collections are cash received only | Client (accountant) |
| D9 | Which events create IN_APP alerts, for tenants and for staff? No in-app templates are seeded and staff alerts are mock data only | Tenant: mirror each tenant event. Staff: new maintenance request, job assigned, payment recorded, lease expiring, job failure | Seed IN_APP templates for every tenant event. Staff alerts: new tenant maintenance request (managers), job assigned (that technician), failed scheduled job (super admins). Nothing else in v1 | Dunith |
| D10 | Does a manual `POST /notifications/send` bypass the tenant's channel preferences? The mock does | Bypass. Respect the preference | **DECIDED by Dunith, 2026-12-04:** manual sends respect the tenant's channel preferences (422 `errors.channel` when the channel is switched off, in app always allowed), with one exception: `OVERDUE_NOTICE`, `RENT_REVISION_NOTICE` and `SETTLEMENT_STATEMENT` are critical and always go by email even if the tenant switched email off. Their other channels still respect preferences. Details in 7.5 | Dunith (decided) |
| D11 | Email, SMS and WhatsApp providers (open in proposal 14.2) | SES or Resend. Dialog, Notify.lk or Twilio. Meta WhatsApp Cloud | Build a provider interface plus a log driver first, then add real providers once the client has accounts. Resend for email in development | Client |
| D12 | Object storage and file URLs | S3, R2, local disk. Signed URLs on the API or provider presigned URLs | R2 or S3 in production, MinIO in Docker Compose for dev. Signed URLs served by the API (6.1) so the URL stays on one origin and can be revoked | Dasun |
| D13 | Id format | UUID v4, UUID v7, cuid | UUID (`@default(uuid())`), opaque to the frontend | Dasun |
| D14 | Money column type | `NUMERIC(12,2)` as approved in the proposal. Integer cents | `NUMERIC(12,2)` with `toCents` and `fromCents` in one place. Max Rs. 10 billion, plenty | Dasun |
| D15 | Payment corrections: the contract has no way to reverse a mistaken payment, yet voiding a paid invoice tells staff to reverse allocations first | A: add `POST /payments/{id}/reverse` (SA, AC): reversing ledger entry, allocations undone, receipt marked void, audit. B: no endpoint in v1, fix with adjustments in the database | **DECIDED by Dunith, 2026-12-04:** option A. `POST /payments/{id}/reverse` (SA, AC) takes a `reasonType` (Recorded by mistake, Cheque bounced, Other) and a reason: reversing ledger entry, allocations undone, invoice balances restored, receipt voided and shown as REVERSED, audit action `REVERSE`. **Cheque bounced backfills** the late penalties for the days the invoice looked paid (grace and cap respected), the other types do not. Details in 4.4 | Dunith (decided) |
| D16 | Are on-screen signatures enough legally (open in proposal 14.2) | Drawn signature plus metadata. Add a certified e-signature later | Store PNG, name, time, IP, user agent and an image hash. Client confirms with legal | Client |
| D17 | Login lockout and 2FA (proposal section 10) | Lockout after N failures, optional TOTP | Rate limit plus lockout after 5 failures for 15 minutes (429 `TOO_MANY_ATTEMPTS`), no 2FA in v1 | Dasun, client |
| D18 | A voided maintenance invoice: can the job be invoiced again? The mock keeps `invoiceId` set and costs locked forever | Keep locked. Clear `invoiceId` and unlock costs on void | Clear it, so staff can correct and re-invoice | Dunith |
| D19 | VAT or any tax on invoices (open in proposal 14.2) | None. A tax rate field per invoice | None at launch, the contract has no tax fields, adding them later is a new field | Client |
| D20 | Legacy data and volume (open in proposal 14.2: number of units and data to migrate) | Seed only. CSV import scripts with a dry run | Seed only now, import scripts as a P3 before go-live once the client shares data | Client |
| D21 | Hosting and deployment target (open in proposal 14.2) | AWS, DigitalOcean, Coolify VPS | Whatever the client's account allows, containerised either way | Client |
| D22 | Missed scheduled runs | No back fill (mock). Back fill missed penalty days from payment history | No back fill of penalties. `generate-invoices` self heals (section 5) | Dasun, client |
| D23 | [FE notes] Lease creation is two requests (`POST /leases` then `POST /leases/{id}/agreements`). If the upload fails the lease exists with no agreement | Keep two calls. Add a `hasAgreement` flag or "missing agreement" list. Combined multipart endpoint | Keep two calls for v1 and return a `hasAgreement` boolean on `Lease` as a small contract change so the UI can flag it | Sajjad or client, Dunith |
| D24 | [FE notes] Does terminating a lease update the unit status? The notes say yes, the mock leaves the unit OCCUPIED until the settlement completes (then VACANT) | Unit stays OCCUPIED until settlement completes. Unit shows a move-out state at terminate | **DECIDED by Dunith, 2026-12-04:** terminating a lease sets the unit to `MOVING_OUT` (new `UnitStatus` value), settlement completion sets it to VACANT. MOVING_OUT counts as occupied in occupancy figures. Details in 4.6 | Dunith (decided) |
| D25 | [FE notes] Settlement approve and complete are two calls, the UI retries Complete if it fails. Should there be one transactional call | Keep two idempotent-safe calls. One `approve` that also completes | Keep two calls (current contract, UI already handles failure), make each safe to retry, completing twice is 409 | Sajjad or Dunith |
| D26 | [FE notes] Tenants pay offline and "see bank details and a payment reference". The contract has bank details but no reference | Reference is the unit number. The invoice number. A per tenant code | Unit number plus tenant name as the reference (no new field). Staff record the payment, matching is manual | Client (accountant) |
| D27 | [FE notes] Recurring expenses rule proposed by the frontend (1st of month, copy the latest recurring expense per category and vendor, setting the latest copy to non recurring ends the series). Confirm or replace | Confirm as in 4.8. Replace with a separate recurring template table | Confirm as built. It is in the contract and the mock | Sajjad or client |
| D28 | [FE notes] Rent revision timing. A 12 month lease ends the day before its anniversary, so it never gets a revision unless renewed. Anniversary versus fixed date also unconfirmed (proposal 14.2) | Revise on renewal and for leases longer than 12 months only (as built). Also apply the increase on renewal. Fixed calendar date for all leases | As built (anniversary, only while `nextRevisionDate <= endDate`) and have staff set the new rent on renewal (`RenewLeaseRequest.monthlyRentCents`). Ask the client whether renewal should apply the increase automatically | Client |
| D29 | [FE notes] Are tenant ID document uploads (NIC or passport copy) needed | No. Yes, a new upload endpoint and `TenantDocument` model | No for v1 (no endpoint in the contract). If yes it is a P3 contract change | Client |

---

## 11. Endpoint checklist

Update the Status column as you go (`Not started`, `In progress`, `Done`, `Integrated` once the frontend works against it). Pages are the frontend routes that call the endpoint.

| Endpoint | Used by page | Priority | Status |
| -------- | ------------ | -------- | ------ |
| POST `/auth/login` | /login | P1 | Not started |
| POST `/auth/refresh` | Every page (silent retry on 401) | P1 | Not started |
| POST `/auth/logout` | User menu (all pages) | P1 | Not started |
| GET `/auth/me` | App load (all pages) | P1 | Not started |
| POST `/auth/forgot-password` | /forgot-password | P2 | Not started |
| POST `/auth/reset-password` | /reset-password | P2 | Not started |
| POST `/auth/set-password` | /set-password (invite link) | P2 | Not started |
| POST `/auth/change-password` | /profile | P2 | Not started |
| GET `/users` | /settings/users | P2 | Not started |
| GET `/users/{id}` | /settings/users | P2 | Not started |
| POST `/users` | /settings/users | P2 | Not started |
| PATCH `/users/{id}` | /settings/users | P2 | Not started |
| GET `/roles` | No screen yet (service only) | P3 | Not started |
| PUT `/roles/{id}/permissions` | No screen yet (service only) | P3 | Not started |
| GET `/audit-logs` | No screen yet (service only) | P3 | Not started |
| GET `/settings/billing` | /settings/rates | P1 | Not started |
| PUT `/settings/billing` | /settings/rates | P1 | Not started |
| GET `/settings/reminders` | /notifications (reminder schedule) | P2 | Not started |
| PUT `/settings/reminders` | /notifications (reminder schedule) | P2 | Not started |
| GET `/properties` | /settings/property, /units | P1 | Not started |
| GET `/properties/{id}` | /settings/property, /units | P1 | Not started |
| POST `/properties` | No screen yet (single property at launch) | P2 | Not started |
| PATCH `/properties/{id}` | /settings/property | P1 | Not started |
| POST `/properties/{id}/logo` | /settings/property | P2 | Not started |
| GET `/property/payment-info` | /pay-info | P1 | Not started |
| GET `/me/tenant` | /profile (tenant) | P1 | Not started |
| PATCH `/me/tenant` | /profile (tenant) | P1 | Not started |
| GET `/me/notification-preferences` | /profile (tenant) | P2 | Not started |
| PUT `/me/notification-preferences` | /profile (tenant) | P2 | Not started |
| GET `/units` | /units, /units/[id] | P1 | Not started |
| GET `/units/{id}` | /units, /units/[id] | P1 | Not started |
| POST `/units` | /units, /units/[id] | P1 | Not started |
| PATCH `/units/{id}` | /units, /units/[id] | P1 | Not started |
| GET `/tenants` | /tenants, /tenants/new, /tenants/[id], /tenants/[id]/edit | P1 | Not started |
| GET `/tenants/{id}` | /tenants, /tenants/new, /tenants/[id], /tenants/[id]/edit | P1 | Not started |
| POST `/tenants` | /tenants, /tenants/new, /tenants/[id], /tenants/[id]/edit | P1 | Not started |
| PATCH `/tenants/{id}` | /tenants, /tenants/new, /tenants/[id], /tenants/[id]/edit | P1 | Not started |
| GET `/leases` | /leases, /leases/[id] | P1 | Not started |
| GET `/leases/{id}` | /leases, /leases/[id] | P1 | Not started |
| POST `/leases` | /leases, /leases/[id] | P1 | Not started |
| PATCH `/leases/{id}` | /leases, /leases/[id] | P1 | Not started |
| POST `/leases/{id}/renew` | /leases, /leases/[id] | P1 | Not started |
| POST `/leases/{id}/terminate` | /leases, /leases/[id] | P1 | Not started |
| GET `/leases/{id}/balance` | /leases/[id], /billing/payments (record payment) | P1 | Not started |
| GET `/leases/{id}/outstanding-charges` | /leases/[id], /billing/payments (record payment) | P1 | Not started |
| GET `/leases/{id}/ledger` | /billing/ledger, /leases/[id] | P1 | Not started |
| GET `/leases/{id}/agreements` | /leases/[id], /documents (tenant) | P1 | Not started |
| POST `/leases/{id}/agreements` | /leases/[id], /documents (tenant) | P1 | Not started |
| GET `/leases/{id}/agreements/{agreementId}/download` | /leases/[id], /documents (tenant) | P1 | Not started |
| GET `/leases/{id}/rent-revisions` | /leases/[id] | P2 | Not started |
| POST `/leases/{id}/rent-revisions` | /leases/[id] | P2 | Not started |
| GET `/rent-revisions` | /billing/rent-revisions, /documents (tenant) | P2 | Not started |
| GET `/rent-revisions/{id}/notice/pdf` | /billing/rent-revisions, /documents (tenant) | P2 | Not started |
| GET `/invoices` | /billing/invoices, /billing/invoices/[id] | P1 | Not started |
| GET `/invoices/{id}` | /billing/invoices, /billing/invoices/[id] | P1 | Not started |
| POST `/invoices` | /billing/invoices, /billing/invoices/[id] | P1 | Not started |
| POST `/invoices/generate` | /billing/invoices, /billing/invoices/[id] | P1 | Not started |
| POST `/invoices/{id}/send` | /billing/invoices, /billing/invoices/[id] | P1 | Not started |
| POST `/invoices/{id}/void` | /billing/invoices, /billing/invoices/[id] | P1 | Not started |
| GET `/invoices/{id}/pdf` | /billing/invoices, /billing/invoices/[id] | P1 | Not started |
| GET `/payments` | /billing/payments | P1 | Not started |
| GET `/payments/{id}` | /billing/payments | P1 | Not started |
| POST `/payments` | /billing/payments | P1 | Not started |
| POST `/payments/{id}/reverse` | /billing/receipts/[id] (Reverse payment) | P2 | Not started |
| GET `/receipts` | /billing/receipts, /billing/receipts/[id] | P1 | Not started |
| GET `/receipts/{id}` | /billing/receipts, /billing/receipts/[id] | P1 | Not started |
| GET `/receipts/{id}/pdf` | /billing/receipts, /billing/receipts/[id] | P1 | Not started |
| GET `/penalties` | /penalties | P2 | Not started |
| GET `/penalties/{id}` | /penalties | P2 | Not started |
| POST `/penalties/{id}/waive` | /penalties | P2 | Not started |
| GET `/maintenance-jobs` | /maintenance, /maintenance/[id], tenant requests | P2 | Not started |
| GET `/maintenance-jobs/{id}` | /maintenance, /maintenance/[id], tenant requests | P2 | Not started |
| GET `/maintenance-staff` | /maintenance (assign picker) | P2 | Not started |
| POST `/maintenance-jobs` | /maintenance, /maintenance/[id], tenant requests | P2 | Not started |
| PATCH `/maintenance-jobs/{id}` | /maintenance, /maintenance/[id], tenant requests | P2 | Not started |
| POST `/maintenance-jobs/{id}/cost-lines` | /maintenance, /maintenance/[id], tenant requests | P2 | Not started |
| DELETE `/maintenance-jobs/{id}/cost-lines/{lineId}` | /maintenance, /maintenance/[id], tenant requests | P2 | Not started |
| POST `/maintenance-jobs/{id}/photos` | /maintenance, /maintenance/[id], tenant requests | P2 | Not started |
| POST `/maintenance-jobs/{id}/complete` | /maintenance, /maintenance/[id], tenant requests | P2 | Not started |
| POST `/maintenance-jobs/{id}/invoice` | /maintenance, /maintenance/[id], tenant requests | P2 | Not started |
| GET `/expense-categories` | /expenses | P2 | Not started |
| POST `/expense-categories` | /expenses | P2 | Not started |
| PATCH `/expense-categories/{id}` | /expenses | P2 | Not started |
| DELETE `/expense-categories/{id}` | /expenses | P2 | Not started |
| GET `/expenses` | /expenses | P2 | Not started |
| GET `/expenses/{id}` | /expenses | P2 | Not started |
| POST `/expenses` | /expenses | P2 | Not started |
| PATCH `/expenses/{id}` | /expenses | P2 | Not started |
| DELETE `/expenses/{id}` | /expenses | P2 | Not started |
| POST `/expenses/{id}/receipt` | /expenses | P2 | Not started |
| GET `/inventory-items` | /inventory | P3 | Not started |
| POST `/inventory-items` | /inventory | P3 | Not started |
| PATCH `/inventory-items/{id}` | /inventory | P3 | Not started |
| DELETE `/inventory-items/{id}` | /inventory | P3 | Not started |
| POST `/inventory-items/{id}/photos` | /inventory | P3 | Not started |
| GET `/inspections` | /inventory/inspections/[id], /documents (tenant) | P3 | Not started |
| GET `/inspections/{id}` | /inventory/inspections/[id], /documents (tenant) | P3 | Not started |
| POST `/inspections` | /inventory/inspections/[id], /documents (tenant) | P3 | Not started |
| PATCH `/inspections/{id}/lines/{lineId}` | /inventory/inspections/[id], /documents (tenant) | P3 | Not started |
| POST `/inspections/{id}/lines/{lineId}/photos` | /inventory/inspections/[id], /documents (tenant) | P3 | Not started |
| POST `/inspections/{id}/complete` | /inventory/inspections/[id], /documents (tenant) | P3 | Not started |
| POST `/inspections/{id}/signatures` | /inventory/inspections/[id], /sign (tenant) | P3 | Not started |
| GET `/inspections/{id}/compare` | /inventory/inspections/[id], /documents (tenant) | P3 | Not started |
| GET `/inspections/{id}/pdf` | /inventory/inspections/[id], /documents (tenant) | P3 | Not started |
| GET `/settlements` | /settlements, /settlements/[leaseId], /documents (tenant) | P3 | Not started |
| GET `/settlements/{id}` | /settlements, /settlements/[leaseId], /documents (tenant) | P3 | Not started |
| POST `/settlements/{leaseId}` | /settlements, /settlements/[leaseId], /documents (tenant) | P3 | Not started |
| POST `/settlements/{id}/signatures` | /settlements/[leaseId], /sign (tenant) | P3 | Not started |
| POST `/settlements/{id}/approve` | /settlements, /settlements/[leaseId], /documents (tenant) | P3 | Not started |
| POST `/settlements/{id}/complete` | /settlements, /settlements/[leaseId], /documents (tenant) | P3 | Not started |
| GET `/settlements/{id}/statement/pdf` | /settlements, /settlements/[leaseId], /documents (tenant) | P3 | Not started |
| GET `/notifications` | /notifications, top bar bell (all pages) | P2 | Not started |
| POST `/notifications/read-all` | /notifications, top bar bell (all pages) | P2 | Not started |
| POST `/notifications/send` | /notifications, top bar bell (all pages) | P2 | Not started |
| POST `/notifications/{id}/read` | /notifications, top bar bell (all pages) | P2 | Not started |
| GET `/notification-templates` | /settings/templates | P2 | Not started |
| PATCH `/notification-templates/{id}` | /settings/templates | P2 | Not started |
| POST `/notification-templates/{id}/preview` | /settings/templates | P2 | Not started |
| GET `/dashboard/summary` | /dashboard | P1 | Not started |
| GET `/reports/tenant-statement` | /reports/[report], /statements (tenant) | P2 | Not started |
| GET `/reports/income-expense` | /reports, /reports/[report] | P2 | Not started |
| GET `/reports/profit-loss` | /reports, /reports/[report] | P2 | Not started |
| GET `/reports/arrears` | /reports, /reports/[report] | P2 | Not started |
| GET `/reports/occupancy` | /reports, /reports/[report] | P2 | Not started |
| GET `/files/{id}` | Any screen showing a file, photo or signature | P1 | Not started |


---

## 12. Integration plan and testing

### 12.1 How switching works today

The switch is **global**: `NEXT_PUBLIC_USE_MOCKS=false` sends every call to the backend, it is not per module. That works fine for incremental testing. Build in the order below, run the frontend against the real backend after each slice, and the screens of modules you have not built yet simply show their error state while the built ones work. Keep a second copy of the frontend in mock mode on another port (`pnpm dev -p 3001` with mocks on) as a side by side visual reference.

If you later want a true hybrid (some modules real, some mock), ask Dunith for a small `NEXT_PUBLIC_REAL_MODULES` flag (the MSW handlers filtered by path prefix, matching requests sent to `API_ORIGIN`). It is not built, and mixed mode breaks as soon as a real screen references a mock id from another module, so prefer the slice order below.

### 12.2 Build order

Each slice lists what must exist before the matching frontend screens work. Run the listed checks before moving on.

| Slice | Modules (endpoints) | Frontend screens that start working | Done when |
| ----- | ------------------- | ------------------------------------ | --------- |
| 0. Foundation | Nest app on port 4000, Prisma schema and first migration, Docker Compose (Postgres 16, Redis, MinIO), config, CORS, global prefix `/api/v1`, exception filter, validation pipe, pagination helper, money and clock helpers, audit service, health check, OpenAPI, seed skeleton, CI | none yet | Error shape and 422 mapping unit tested, `roundDivide` tests ported |
| 1. Auth and users (P1/P2) | `/auth/*`, `/users`, role guards, scoping helpers, audit of logins | `/login`, app shell, `/profile`, `/settings/users`, `/forgot-password` | Login as all 8 seed users, refresh and logout work, Playwright "signs in" tests reach the dashboard shell |
| 2. Portfolio (P1) | `/properties`, `/property/payment-info`, `/units`, `/tenants`, `/leases` (create, renew, terminate, agreements), `/files`, `/settings/billing`, `/me/tenant` | `/units`, `/tenants`, `/leases`, `/settings/property`, `/settings/rates`, `/pay-info`, documents | Create tenant, lease and upload an agreement end to end, 409 rules hold |
| 3. Billing (P1) | `/invoices` incl. generate, send, void, PDF. `/payments`, `/receipts`, `/leases/{id}/balance`, `outstanding-charges`, `ledger`, PDFs, `/dashboard/summary` | `/billing/*`, record payment flow, tenant home, `/dashboard` | Playwright "admin records a payment" passes. Worked examples 4.1 and 4.4 pass as tests |
| 4. Jobs and automation (P2) | BullMQ setup, `sync-statuses`, `generate-invoices`, `accrue-penalties`, `rent-revision`, `/penalties` incl. waive, `/rent-revisions`, `/settings/reminders` | `/penalties`, `/billing/rent-revisions`, lease rent revisions panel | Time-mocked job tests across month and year boundaries, idempotent reruns |
| 5. Notifications (P2) | Notification service, templates, preferences, `/notifications`, `/notification-templates`, reminder and expiry jobs, provider interface with a log driver | `/notifications`, bell, `/settings/templates` | Preview works, preferences respected, dedupe verified |
| 6. Maintenance and expenses (P2) | `/maintenance-*`, photos, complete and invoice, `/expense-*`, `recurring-expenses` job | `/maintenance`, `/expenses`, tenant requests | Worked example 4.7, recurring job idempotent |
| 7. Reports and exports (P2) | `/reports/*` JSON, PDF and real `.xlsx` | `/reports/*`, `/statements` | Totals reconcile with the dashboard, `.xlsx` opens in Excel |
| 8. Inventory and settlements (P3) | `/inventory-items`, `/inspections` incl. compare, signatures, PDFs, `/settlements` | `/inventory`, `/inventory/inspections/[id]`, `/settlements/*`, `/sign` | Playwright settlement test passes, worked examples 4.9 and 4.10 pass |
| 9. Hardening | `/roles`, `/audit-logs`, monthly statements job, backups, rate limiting, logo on PDFs, performance with 500 row pages, security review | (no new screens) | `pnpm test:e2e` fully green against the backend |

Do the **seed script early** (end of slice 2, extended each slice): the frontend is only convincing with data, and the Playwright tests depend on it.

### 12.3 How to test

1. **Port the mock's unit tests first.** `frontend/src/mocks/__tests__/rules.test.ts` and the others contain the worked examples (penalties, allocation order, rent revision, settlement refund, deduction rule). Make Jest versions against your services. Proposal section 12 targets full coverage on financial calculations.
2. **Role matrix test.** (The frontend already has a Vitest case that a tenant opening another tenant's invoice and invoice PDF gets 403, mirror it for every scoped resource.) Generate a table driven Supertest suite from the Roles column of `api-contract.md` section 2: for each endpoint and each role assert 200 or 201 for allowed roles and 403 for the others, 401 with no token. Add scoping tests for TN and MT.
3. **Contract conformance.** Validate responses against `types.ts` shapes in integration tests (for example generate JSON Schemas from `types.ts` with `ts-json-schema-generator`, or write zod mirrors) so a field rename never ships silently. Check money fields are integers and timestamps end in `+05:30`.
4. **Job tests** with the injected clock: month end, billing day 28, leap day, year boundary, rerun the same day twice, simulate a missed day.
5. **Point the frontend at the backend** (1.5), seed with `pnpm seed:reset`, click through each role.
6. **Run the Playwright smoke tests against the backend.** The config always builds with mocks on, but it reuses an existing server on port 3100 (`reuseExistingServer: true`), so start your own server first:

```bash
# terminal 1: backend, freshly seeded
cd backend && pnpm seed:reset && pnpm start

# terminal 2: frontend built against the backend, served on the port Playwright expects
cd frontend
NEXT_PUBLIC_USE_MOCKS=false NEXT_PUBLIC_API_URL=http://localhost:4000 pnpm build
pnpm start -p 3100

# terminal 3: run the smoke tests one project at a time (it finds the server on 3100 and reuses it)
cd frontend && npx playwright install chromium   # first time only
npx playwright test --project=mobile --workers=1
# reseed (cd backend && pnpm seed:reset), then:
npx playwright test --project=desktop --workers=1
```

   PowerShell: `$env:NEXT_PUBLIC_USE_MOCKS="false"; $env:NEXT_PUBLIC_API_URL="http://localhost:4000"; pnpm build; pnpm start -p 3100`. Reseed before each run: the tests record a payment and complete a settlement. The config has two projects (phone and desktop) and runs every test in both. In mock mode each browser starts from a fresh in-memory seed, but against a real database the second project meets data the first one changed (A-304 is already settled), so run the projects one at a time with a reseed in between, as above. Always pass `--workers=1`: the specs share one database, so parallel workers collide (QA-09). Specs: `smoke.spec.ts` (admin dashboard, tenant home, record payment), `settlement.spec.ts` (A-304 move-out settlement), `layout-a11y.spec.ts` (accessibility, mostly independent of data).
7. **Other frontend checks to keep green:** `pnpm typecheck`, `pnpm lint` (includes the em dash check), `pnpm test` (mock tests).
8. **Compare with the mock.** For any rule you doubt, run the same scenario in mock mode and compare the JSON.

### 12.4 Definition of done for an endpoint

Implements the exact request and response types from `types.ts`. Roles and scoping enforced. Validation errors in the 422 shape. Audit row written where listed. Money in integer cents, timestamps `+05:30`. Unit and integration tests. Appears in OpenAPI. Checklist row (section 11) updated. Frontend screen verified in the browser against the real API.

---

## 13. Backend Quick Start prompt

Paste this into Claude Code opened at the repository root (`rms-web`). It scaffolds `/backend` and stops for review before building features.

````text
You are setting up the NestJS backend for the Rental Management System (RMS) in the /backend folder of this monorepo. Do not touch /frontend.

Read these first, completely:
1. CLAUDE.md (project rules, they apply to the backend too)
2. docs/BACKEND_HANDOVER.md (the full spec, especially sections 1, 2, 5, 8 and 12)
3. frontend/src/lib/api/types.ts (the API contract, the source of truth for every request and response)
4. docs/api-contract.md and docs/backend-notes.md
5. docs/RMS_Technical_Proposal.docx (architecture and scope)

Hard rules:
- Never use the em dash character anywhere: code, comments, error messages, docs or commit messages. Use commas, periods, colons or parentheses.
- Never add any AI or Claude attribution, "Generated with", "Co-Authored-By" or similar anywhere.
- TypeScript strict mode, no "any" unless justified in a comment.
- Money is integer cents in the API (field names end in Cents) and NUMERIC(12,2) in PostgreSQL, converted in one helper. Rates are integer basis points. Round half up with integer math. Never use float math for money.
- Timezone is Asia/Colombo for every business date. Timestamps are serialised with the +05:30 offset. Use an injectable clock.
- API prefix is /api/v1, port 4000. Error body is { statusCode, code, message, errors? } exactly as in handover section 2.7.
- Commits follow Conventional Commits in plain English, for example "feat(backend): scaffold nest app". Work on a branch named feature/be-foundation, never on main or develop.

Task: scaffold only, no business endpoints yet.
1. Create the NestJS project in /backend with pnpm, strict TypeScript, ESLint, Prettier, Jest and Supertest. Add a lint script that fails if the em dash character appears in backend source or docs.
2. Add dependencies: @nestjs/config, @nestjs/swagger, @nestjs/jwt, @nestjs/bullmq, bullmq, ioredis, prisma and @prisma/client, argon2, cookie-parser, helmet, class-validator and class-transformer (or zod with a pipe), luxon, exceljs, puppeteer, @aws-sdk/client-s3.
3. Create the module folders from handover section 1.2 (auth, users, properties, tenants, leases, billing, rent-revision, penalties, notifications, maintenance, expenses, inventory, settlements, reports, dashboard, jobs, common). Each is an empty Nest module for now, registered in AppModule.
4. In common/: money utils (toCents, fromCents, roundDivide, percentOf, dailyPenalty, revisedRent) with unit tests that port the worked examples from frontend/src/mocks/__tests__/rules.test.ts; a Clock service for Asia/Colombo; the global exception filter and validation pipe that produce the 422 VALIDATION_FAILED shape; a pagination helper (page, pageSize max 500, search, sort, totalPages at least 1); an audit service; a role guard with a Roles decorator using the codes SUPER_ADMIN, MANAGER, ACCOUNTANT, MAINTENANCE, TENANT; a document sequence service for INV-YYYY-NNNNNN, RCT-YYYY-NNNNNN and MJ-YYYY-NNNN.
5. Create prisma/schema.prisma from handover section 8 (enums from types.ts, all models, the partial unique indexes in a raw SQL migration), run the first migration, and add a seed script skeleton (prisma/seed.ts) that refuses to run in production and creates the 8 demo logins with the password from SEED_PASSWORD and the reference data from handover section 9.2.
6. Configure main.ts: global prefix api/v1, CORS for FRONTEND_ORIGIN with credentials and exposed Content-Disposition header, helmet, cookie-parser, Swagger at /api/docs, graceful shutdown.
7. Add docker-compose.yml with postgres:16, redis and minio, plus .env.example listing every variable from handover section 1.5. Add a GET /api/v1/health endpoint.
8. Add GitHub Actions CI for lint, typecheck, unit tests and build.
9. Replace backend/README.md with setup instructions (install, env, docker compose up, migrate, seed, start, test) and a pointer to docs/BACKEND_HANDOVER.md.

When the scaffold builds and its tests pass, stop and show me: the folder tree, the commands to run it, what you decided where the handover left a choice (reference the decision IDs in section 10), and the proposed first slice (auth and users, section 12.2). Do not start that slice until I confirm.
````

---

## Appendix: where each backend-notes entry is handled

| Date | Entry | Where in this document |
| ---- | ----- | ---------------------- |
| 2026-12-02 | Outstanding charges endpoint for Record Payment | 3.5 (leases), 3.14, 4.4 |
| 2026-12-02 | Seed lease with an upcoming rent revision | 4.2 (only ACTIVE leases revised), 9.4 |
| 2026-12-03 | Maintenance photos, assign picker and invoice line items | 3.7, 4.7, 6.1 |
| 2026-12-03 | Invoice line items for maintenance invoices | 4.7, 8 (`InvoiceLine`), 6.2 |
| 2026-12-03 | Expense category update and delete, recurring expense rule | 4.8, 5, 9.2 |
| 2026-12-03 | Inventory item photos and move-out prefill | 4.9, 6.1 |
| 2026-12-03 | Approval closes the lease in the UI | 4.10 |
| 2026-12-03 | Replacement cost on inspection lines | 4.9, 8 (`InspectionLine.replacementCost`) |
| 2026-12-03 | Seed consistency for settlements and inspections | 4.10, 9.1, 9.4 |
| 2026-12-04 | Reports, reminder schedule and property profile | 4.11, 6.2, 6.3, 7.3 |
| 2026-12-04 | Template placeholders are snake_case | 7.2, 9.2 |
| 2026-12-04 | In app alerts seeded for every role | 7.4, 9.5, D9 |
| 2026-12-04 | Tenant portal endpoints and bank details | 2.5, 7.5, 3.3, 9.2 |
| 2026-12-04 | Second demo tenant with overdue rent | 9.1 |
