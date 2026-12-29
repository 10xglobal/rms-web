# RMS API Contract

This is the contract the frontend calls and the backend (Dasun) implements. The typed source of truth is `frontend/src/lib/api/types.ts` (every request, response and filter type named below lives there). The service files in `frontend/src/lib/api/services/` map one method to one endpoint. Keep this document and `types.ts` in sync: a test (`frontend/src/mocks/__tests__/contract.test.ts`) fails when an endpoint in the mock server is missing from the tables below, or the other way round.

The frontend currently runs against an MSW mock of this exact contract (`NEXT_PUBLIC_USE_MOCKS=true`, the default). The mock is a reference implementation of the business rules in section 4, with worked examples.

## 1. Conventions

**Base URL.** `{API_ORIGIN}/api/v1`. The frontend reads `NEXT_PUBLIC_API_URL` (the origin only, for example `http://localhost:4000`) and always appends `/api/v1`. All paths below are relative to `/api/v1`.

**Format.** JSON request and response bodies, `Content-Type: application/json`. File uploads use `multipart/form-data`. Dates are `YYYY-MM-DD`. Timestamps are ISO 8601 with the `+05:30` offset (Asia/Colombo), for example `2026-12-02T09:05:00+05:30`. The UI displays dates as "02 Dec 2026".

**Money.** Integer cents of LKR, never floats or strings. Every money field name ends in `Cents`. Example: `12500000` is "Rs. 125,000.00". Rates are integer basis points, field names end in `Bps` (100 = 1%, 1000 = 10%). All server side arithmetic must use integers, rounding half up (`roundDivide` in `frontend/src/mocks/domain/rules.ts` is the reference).

**IDs.** Opaque strings. Human readable numbers (`INV-2026-000123`, `RCT-2026-000045`, `MJ-2026-0042`) are separate `number` fields, sequential per prefix and restarting each year.

**Authentication.** `Authorization: Bearer <accessToken>` on every endpoint except those marked PUBLIC. The access token is short lived (the mock uses 15 minutes, `expiresIn` is in seconds). The refresh token is an HTTP-only, SameSite cookie set by `POST /auth/login`, sent with `credentials: "include"`. On a 401 the client calls `POST /auth/refresh` once, stores the new `accessToken` and retries. If refresh fails the user is signed out.

**Roles.** Codes used in the tables: `SA` Super Admin, `MG` Manager, `AC` Accountant, `MT` Maintenance, `TN` Tenant. `PUBLIC` needs no token. `ANY` needs a valid token but no particular role. A role not listed gets `403`. Rows marked `TN` are scoped: a tenant only ever sees or touches records that belong to their own tenant profile (`User.tenantId`), and gets `403` on anyone else's. `MT` on maintenance jobs is scoped to jobs assigned to them.

**Pagination, search, sort.** List endpoints return `Paginated<T>`: `{ items, total, page, pageSize, totalPages }`. Every list takes the standard list params `page` (default 1), `pageSize` (default 20, max 500), `search` (case insensitive, matches the fields noted per endpoint) and `sort` (field name, prefix `-` for descending). In the tables below "list params" means those four, and any other query params are listed after them. Boolean query params are `true` or `false`. Multi value params are comma separated.

**Errors.** Every non 2xx response has the body `{ statusCode, code, message, errors? }` (`ApiErrorBody`):

| Status | code | When |
| ------ | ---- | ---- |
| 401 | `UNAUTHENTICATED` | missing, invalid or expired token |
| 401 | `INVALID_CREDENTIALS` | wrong email or password on login |
| 403 | `FORBIDDEN` | role not allowed, or a tenant touching another tenant's record |
| 403 | `ACCOUNT_DISABLED` | login for a disabled user |
| 404 | `NOT_FOUND` | unknown id |
| 409 | `CONFLICT` | state does not allow the action (unit already leased, settlement already approved, duplicate email) |
| 422 | `VALIDATION_FAILED` | invalid body; `errors` maps field path to messages, for example `{ "email": ["Enter a valid email address"] }` |
| 500 | `INTERNAL_ERROR` | unexpected failure |

**Files.** Stored files are returned as `FileRef` (`{ id, name, contentType, sizeBytes, url }`). `url` is a signed, time limited, directly loadable URL (an `<img>` tag must be able to load it without an Authorization header). Uploads are limited to 10 MB. Images are JPEG, PNG, GIF, WebP, AVIF or SVG, judged by their first bytes; a HEIC photo is refused with 422 and a message asking for a JPEG or PNG, because most browsers cannot show it. Documents (PDFs) are returned as `application/pdf` with a `Content-Disposition` filename.

**Audit.** Every create, update, delete, payment, waiver, void, approval, signature and settlement writes an `AuditLog` (user, action, entity, before and after, IP, time). Audit rows are append only.

**Ledger.** `LedgerEntry` rows are append only. Corrections are reversing entries, never edits. `balanceAfterCents` is the running balance, positive means the tenant owes money.

## 2. Endpoints

### 2.1 Authentication

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| POST | /auth/login | PUBLIC | none | `LoginRequest` | `LoginResponse` (sets refresh cookie) |
| POST | /auth/refresh | PUBLIC | none | none (refresh cookie) | `RefreshResponse` |
| POST | /auth/logout | ANY | none | none | 204 (clears the cookie) |
| GET | /auth/me | ANY | none | none | `User` |
| POST | /auth/forgot-password | PUBLIC | none | `ForgotPasswordRequest` | 204 (always, to avoid revealing which emails exist) |
| POST | /auth/reset-password | PUBLIC | none | `ResetPasswordRequest` (password at least 8 characters, token from the emailed link, valid 1 hour, single use) | 204 (410 `TOKEN_INVALID` when the token is expired or used) |
| POST | /auth/set-password | PUBLIC | none | `SetPasswordRequest` (password at least 8 characters, token from the invite email, valid 7 days, single use) | 204 (410 `TOKEN_INVALID` when the token is expired or used) |
| POST | /auth/change-password | ANY | none | `ChangePasswordRequest` | 204 |

### 2.2 Users, roles, audit, settings

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /users | SA | list params, role, status (search: name, email, phone) | none | `Paginated<User>` |
| GET | /users/{id} | SA | none | none | `User` |
| POST | /users | SA | none | `CreateUserRequest` (409 on duplicate email, `tenantId` required for role TENANT) | `User` (201) |
| PATCH | /users/{id} | SA | none | `UpdateUserRequest` (cannot disable or re-role yourself) | `User` |
| GET | /roles | SA | none | none | `RoleRecord[]` |
| PUT | /roles/{id}/permissions | SA | none | `UpdateRolePermissionsRequest` | `RoleRecord` |
| GET | /audit-logs | SA | list params, userId, action, entity, from, to (search: user, entity, entityId) | none | `Paginated<AuditLog>` |
| GET | /settings/billing | SA,MG,AC | none | none | `BillingSettings` |
| PUT | /settings/billing | SA | none | `UpdateBillingSettingsRequest` | `BillingSettings` |
| GET | /settings/reminders | SA,MG,AC | none | none | `ReminderSchedule` |
| PUT | /settings/reminders | SA,MG | none | `UpdateReminderScheduleRequest` | `ReminderSchedule` |

### 2.3 Property and units

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /properties | SA,MG,AC,MT | list params (search: name, city) | none | `Paginated<Property>` |
| GET | /properties/{id} | SA,MG,AC,MT | none | none | `Property` |
| POST | /properties | SA,MG | none | `CreatePropertyRequest` | `Property` (201) |
| PATCH | /properties/{id} | SA,MG | none | `UpdatePropertyRequest` | `Property` |
| POST | /properties/{id}/logo | SA,MG | none | multipart `file` (image only, 422 otherwise) | `Property` (logo set) |
| GET | /property/payment-info | SA,MG,AC,MT,TN | none | none | `PaymentInfo` (name, contact and bank details, the only property data a tenant can read) |
| GET | /me/tenant | TN | none | none | `Tenant` (the signed in tenant) |
| PATCH | /me/tenant | TN | none | `UpdateMyContactRequest` (phone, email, whatsapp only) | `Tenant` |
| GET | /me/notification-preferences | TN | none | none | `NotificationPreferences` (all on by default) |
| PUT | /me/notification-preferences | TN | none | `NotificationPreferences` | `NotificationPreferences` (a switched off channel is skipped when sending to this tenant, in app alerts always arrive, and critical notices always go by email: `OVERDUE_NOTICE`, `RENT_REVISION_NOTICE` and `SETTLEMENT_STATEMENT`) |
| GET | /units | SA,MG,AC,MT,TN | list params, propertyId, status, type, floor (search: unitNo, tenant name). TN sees only their own unit | none | `Paginated<Unit>` |
| GET | /units/{id} | SA,MG,AC,MT,TN | none | none | `Unit` |
| POST | /units | SA,MG | none | `CreateUnitRequest` (409 on duplicate `unitNo` in the property) | `Unit` (201) |
| PATCH | /units/{id} | SA,MG | none | `UpdateUnitRequest` (409 when changing `status` of a unit with a live lease) | `Unit` |

### 2.4 Tenants

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /tenants | SA,MG,AC,TN | list params, status (search: name, ID number, email, phone, unit). TN sees only themselves | none | `Paginated<Tenant>` |
| GET | /tenants/{id} | SA,MG,AC,TN | none | none | `Tenant` |
| POST | /tenants | SA,MG | none | `CreateTenantRequest` (409 on duplicate `idNumber`) | `Tenant` (201, status PROSPECT) |
| PATCH | /tenants/{id} | SA,MG | none | `UpdateTenantRequest` | `Tenant` |

### 2.5 Leases, agreements and rent revisions

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /leases | SA,MG,AC,TN | list params, status, tenantId, unitId, expiringWithinDays (ACTIVE leases ending within N days, for example 30, 60, 90) | none | `Paginated<Lease>` |
| GET | /leases/{id} | SA,MG,AC,TN | none | none | `Lease` |
| POST | /leases | SA,MG | none | `CreateLeaseRequest` (409 when the unit already has a live lease or is under maintenance) | `Lease` (201, status ACTIVE, unit becomes OCCUPIED, tenant ACTIVE) |
| PATCH | /leases/{id} | SA,MG | none | `UpdateLeaseRequest` | `Lease` |
| POST | /leases/{id}/renew | SA,MG | none | `RenewLeaseRequest` | `Lease` |
| POST | /leases/{id}/terminate | SA,MG | none | `TerminateLeaseRequest` | `Lease` (status MOVE_OUT, unit becomes MOVING_OUT) |
| GET | /leases/{id}/balance | SA,MG,AC,TN | none | none | `LeaseBalance` |
| GET | /leases/{id}/outstanding-charges | SA,MG,AC,TN | none | none | `OutstandingCharge[]` (unpaid penalties and invoice balances a payment can be applied to, in AUTO allocation order: penalties, rent, maintenance, then oldest first) |
| GET | /leases/{id}/ledger | SA,MG,AC,TN | list params, from, to (default sort `-createdAt`) | none | `Paginated<LedgerEntry>` |
| GET | /leases/{id}/agreements | SA,MG,AC,TN | none | none | `AgreementDocument[]` (newest version first) |
| POST | /leases/{id}/agreements | SA,MG | none | multipart: `file` (PDF or image), `notes` (optional). Each upload is a new version | `AgreementDocument` (201) |
| GET | /leases/{id}/agreements/{agreementId}/download | SA,MG,AC,TN | none | none | file |
| GET | /leases/{id}/rent-revisions | SA,MG,AC,TN | none | none | `RentRevision[]` (newest first) |
| POST | /leases/{id}/rent-revisions | SA,MG | none | `CreateRentRevisionRequest` (admin override of the date or rate) | `RentRevision` (201) |
| GET | /rent-revisions | SA,MG,AC,TN | list params, leaseId, from, to (search: unit, tenant) | none | `Paginated<RentRevision>` |
| GET | /rent-revisions/{id}/notice/pdf | SA,MG,AC,TN | none | none | PDF notice |

Notes: a lease whose `endDate` has passed while ACTIVE is reported as EXPIRED. `daysToExpiry` is whole days to `endDate`, negative when past. `hasAgreement` is true once at least one agreement version is uploaded. Lease creation is two requests (`POST /leases`, then `POST /leases/{id}/agreements`), so false flags a lease whose upload failed or was skipped.

### 2.6 Billing: invoices, payments, receipts, penalties

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /invoices | SA,MG,AC,TN | list params, status, type, leaseId, tenantId, unitId, period, dueFrom, dueTo (search: number, tenant, unit, description; default sort `-dueDate`) | none | `Paginated<Invoice>` |
| GET | /invoices/{id} | SA,MG,AC,TN | none | none | `InvoiceDetail` (`lineItems` holds the labour and material lines of a MAINTENANCE invoice, empty otherwise) |
| POST | /invoices | SA,AC | none | `CreateInvoiceRequest` | `Invoice` (201, status DRAFT) |
| POST | /invoices/generate | SA,AC | none | `GenerateInvoicesRequest` | `GenerateInvoicesResponse` (idempotent per lease and period) |
| POST | /invoices/{id}/send | SA,AC | none | none | `Invoice` (sets `sentAt`) |
| POST | /invoices/{id}/void | SA,AC | none | `VoidInvoiceRequest` | `Invoice` (status VOID) |
| GET | /invoices/{id}/pdf | SA,MG,AC,TN | none | none | PDF |
| GET | /payments | SA,MG,AC,TN | list params, leaseId, tenantId, method, from, to (default sort `-paidAt`) | none | `Paginated<Payment>` |
| GET | /payments/{id} | SA,MG,AC,TN | none | none | `PaymentDetail` |
| POST | /payments | SA,AC | none | `CreatePaymentRequest` | `CreatePaymentResponse` (201: payment with allocations, plus receipt) |
| POST | /payments/{id}/reverse | SA,AC | none | `ReversePaymentRequest` (`reasonType` MISTAKE, CHEQUE_BOUNCED or OTHER, `reason` at least 5 characters) | `PaymentDetail` (status REVERSED; 409 when already reversed or the method is `DEPOSIT_ADJUSTMENT`) |
| GET | /receipts | SA,MG,AC,TN | list params, leaseId, tenantId, from, to | none | `Paginated<Receipt>` |
| GET | /receipts/{id} | SA,MG,AC,TN | none | none | `Receipt` |
| GET | /receipts/{id}/pdf | SA,MG,AC,TN | none | none | PDF |
| GET | /penalties | SA,MG,AC,TN | list params, leaseId, tenantId, invoiceId, status, from, to (default sort `-date`) | none | `Paginated<Penalty>` |
| GET | /penalties/{id} | SA,MG,AC,TN | none | none | `Penalty` |
| POST | /penalties/{id}/waive | SA | none | `WaivePenaltyRequest` | `Penalty` (status WAIVED, audited) |

Notes: `POST /payments` rejects the method `DEPOSIT_ADJUSTMENT` (created only by settlements). `MANUAL` allocation requires `allocations` totalling no more than `amountCents`. Rent invoices are normally created by the monthly worker, `POST /invoices/generate` runs the same logic on demand.

### 2.7 Maintenance

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /maintenance-jobs | SA,MG,AC,MT,TN | list params, status, priority, unitId, assignedToId, chargeableToTenant (search: number, title, unit, tenant; default sort `-reportedAt`). MT sees assigned jobs, TN sees jobs on their lease or that they requested | none | `Paginated<MaintenanceJob>` |
| GET | /maintenance-jobs/{id} | SA,MG,AC,MT,TN | none | none | `MaintenanceJobDetail` (cost lines and photos) |
| GET | /maintenance-staff | SA,MG | none | none | `MaintenanceStaff[]` (active MAINTENANCE users, for the assign picker) |
| POST | /maintenance-jobs | SA,MG,TN | none | `CreateMaintenanceJobRequest` (TN: own unit only, never chargeable, cannot assign) | `MaintenanceJob` (201: REQUESTED, or APPROVED when assigned) |
| PATCH | /maintenance-jobs/{id} | SA,MG,MT | none | `UpdateMaintenanceJobRequest` (status COMPLETED is rejected, use complete. MT cannot change assignee or chargeable) | `MaintenanceJob` |
| POST | /maintenance-jobs/{id}/cost-lines | SA,MG,MT | none | `CreateCostLineRequest` | `CostLine` (201) |
| DELETE | /maintenance-jobs/{id}/cost-lines/{lineId} | SA,MG,MT | none | none | 204 |
| POST | /maintenance-jobs/{id}/photos | SA,MG,MT,TN | none | multipart: `file` (image only, one per call, 409 on a cancelled job. TN: only on a request they raised) | `FileRef` (201) |
| POST | /maintenance-jobs/{id}/complete | SA,MG,MT | none | none | `MaintenanceJob` |
| POST | /maintenance-jobs/{id}/invoice | SA,AC | none | none | `Invoice` (201, type MAINTENANCE) |

Notes: costs are locked once an invoice exists. Completing a chargeable job with costs and a lease creates a MAINTENANCE invoice due 14 days later. Completing a non chargeable job posts the cost as a "Repairs" expense. `POST /maintenance-jobs/{id}/invoice` covers a chargeable, completed job whose invoice was not created on completion (for example costs were added afterwards). Every maintenance invoice stores a snapshot of the job cost lines as `InvoiceDetail.lineItems`, and the lines add up to `amountCents`. The job pipeline shown in the UI is derived: Reported (REQUESTED), Assigned (APPROVED), In Progress, Completed, Invoiced (`invoiceId` set).

### 2.8 Expenses

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /expense-categories | SA,MG,AC | none | none | `ExpenseCategory[]` |
| POST | /expense-categories | SA,AC | none | `CreateExpenseCategoryRequest` (409 on duplicate name) | `ExpenseCategory` (201) |
| PATCH | /expense-categories/{id} | SA,AC | none | `UpdateExpenseCategoryRequest` (409 on duplicate name, renames follow onto existing expenses) | `ExpenseCategory` |
| DELETE | /expense-categories/{id} | SA,AC | none | none (409 while any expense uses the category) | 204 |
| GET | /expenses | SA,MG,AC | list params, categoryId, recurring, from, to (search: vendor, description, category; default sort `-date`) | none | `Paginated<Expense>` |
| GET | /expenses/{id} | SA,MG,AC | none | none | `Expense` |
| POST | /expenses | SA,AC | none | `CreateExpenseRequest` | `Expense` (201) |
| PATCH | /expenses/{id} | SA,AC | none | `UpdateExpenseRequest` | `Expense` |
| DELETE | /expenses/{id} | SA,AC | none | none | 204 |
| POST | /expenses/{id}/receipt | SA,AC | none | multipart: `file` | `FileRef` (201) |

Notes: an expense with `recurring: true` is a monthly commitment. On the 1st of each month the backend posts a copy (same category, vendor, description and amount, `recurring: true`) of the most recent expense of each category and vendor pair, as long as that expense has `recurring: true`. Setting the latest copy to `recurring: false` ends the series. `ExpenseCategory.recurringDefault` only prefills the Repeat monthly switch on the add expense form.

### 2.9 Inventory and inspections

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /inventory-items | SA,MG,AC,MT | list params, unitId, category, condition (search: name, unit) | none | `Paginated<InventoryItem>` |
| POST | /inventory-items | SA,MG | none | `CreateInventoryItemRequest` | `InventoryItem` (201) |
| PATCH | /inventory-items/{id} | SA,MG,MT | none | `UpdateInventoryItemRequest` | `InventoryItem` |
| DELETE | /inventory-items/{id} | SA,MG | none | none | 204 |
| POST | /inventory-items/{id}/photos | SA,MG,MT | none | multipart: `file` (image, 422 otherwise) | `FileRef` (201, appended to `InventoryItem.photos`) |
| GET | /inspections | SA,MG,AC,MT,TN | list params, leaseId, unitId, type, status (default sort `-date`) | none | `Paginated<Inspection>` |
| GET | /inspections/{id} | SA,MG,AC,MT,TN | none | none | `InspectionDetail` |
| POST | /inspections | SA,MG | none | `CreateInspectionRequest` (copies the unit inventory into lines. 409 if an unfinished inspection of that type exists) | `InspectionDetail` (201) |
| PATCH | /inspections/{id}/lines/{lineId} | SA,MG,MT | none | `UpdateInspectionLineRequest` (move-out: deduction is recalculated from replacement cost unless `deductionCents` is sent) | `InspectionLine` |
| POST | /inspections/{id}/lines/{lineId}/photos | SA,MG,MT | none | multipart: `file` (image) | `FileRef` (201) |
| POST | /inspections/{id}/complete | SA,MG,MT | none | none | `Inspection` (status COMPLETED) |
| POST | /inspections/{id}/signatures | SA,MG,TN | none | `CreateSignatureRequest` (TN may only sign as TENANT. Inspection must be COMPLETED. Becomes SIGNED when tenant and manager have both signed) | `Signature` (201) |
| GET | /inspections/{id}/compare | SA,MG,AC,TN | none | none | `InspectionComparison` (move-out only) |
| GET | /inspections/{id}/pdf | SA,MG,AC,MT,TN | none | none | PDF |

Notes: a MOVE_OUT inspection starts from what the latest move-in inspection of the lease found (`quantityExpected` and `quantityFound` are the move-in found quantity, `condition` is the move-in condition), not from the current unit inventory, so the comparison is like for like. Without a move-in it falls back to the unit inventory. Item photos on `InventoryItem.photos` are reference pictures of the unit, line photos are evidence taken during one inspection. A completed inspection is locked for line edits only once it is SIGNED, so deductions can still be adjusted between COMPLETED and SIGNED.

### 2.10 Deposit settlements

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /settlements | SA,MG,AC,TN | list params, status, leaseId | none | `Paginated<DepositSettlement>` |
| GET | /settlements/{id} | SA,MG,AC,TN | none | none | `SettlementDetail` |
| POST | /settlements/{leaseId} | SA,MG | none | none | `SettlementDetail` (creates or recalculates the DRAFT. Lease must be MOVE_OUT. 409 once approved) |
| POST | /settlements/{id}/signatures | SA,MG,TN | none | `CreateSignatureRequest` | `Signature` (201. Tenant plus manager moves DRAFT to PENDING_APPROVAL) |
| POST | /settlements/{id}/approve | SA,MG | none | none | `SettlementDetail` (409 unless PENDING_APPROVAL) |
| POST | /settlements/{id}/complete | SA,MG,AC | none | none | `SettlementDetail` (409 unless APPROVED) |
| GET | /settlements/{id}/statement/pdf | SA,MG,AC,TN | none | none | PDF |

Notes: `POST /settlements/{leaseId}` takes a lease id, every other `{id}` is a settlement id. Completing posts damage charges to the ledger, applies the deposit as a `DEPOSIT_ADJUSTMENT` payment (no receipt), closes the lease, sets the unit to VACANT (it has been MOVING_OUT since the lease was terminated) and marks the tenant FORMER. Calculating a settlement returns 409 until the move-out inspection is COMPLETED or SIGNED. A negative `refundCents` is a balance due from the tenant. The UI calls approve and then complete in one action for SA and MG, so approval closes the lease and the unit becomes VACANT. If complete fails the settlement stays APPROVED and an explicit Complete action is offered (SA, MG, AC).

### 2.11 Notifications and templates

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /notifications | SA,MG,AC,MT,TN | list params, channel, status, event, tenantId, unreadOnly, mine (staff: in app inbox of the caller). TN sees their own | none | `Paginated<Notification>` |
| POST | /notifications/read-all | SA,MG,AC,MT,TN | mine | none | 204 |
| POST | /notifications/send | SA,MG,AC | none | `SendNotificationRequest` (422 when no active template exists or the tenant switched that channel off, except email for a critical event, see 7.5) | `Notification` (201) |
| POST | /notifications/{id}/read | SA,MG,AC,MT,TN | none | none | `Notification` |
| GET | /notification-templates | SA,MG,AC | none | none | `NotificationTemplate[]` |
| PATCH | /notification-templates/{id} | SA,MG | none | `UpdateNotificationTemplateRequest` | `NotificationTemplate` |
| POST | /notification-templates/{id}/preview | SA,MG | none | `UpdateNotificationTemplateRequest` (unsaved subject or body) | `TemplatePreview` (rendered with sample data) |

Template placeholders use `{{snake_case}}`. Supported: `tenant_name, unit_no, amount, due_date, invoice_no, effective_date, old_rent, new_rent, end_date, days, receipt_no, status, outcome, refund`. Unknown placeholders render as an empty string. The preview endpoint renders the unsaved text with sample data from an active tenant, so the editor can show a live preview.

### 2.12 Dashboard and reports

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /dashboard/summary | SA,MG,AC,MT | from, to (months `YYYY-MM`, inclusive; default is the 12 months ending this month) | none | `DashboardSummary` |
| GET | /reports/tenant-statement | SA,MG,AC,TN | leaseId (required), from, to, format | none | `TenantStatementReport`, or a file when `format` is pdf or xlsx |
| GET | /reports/income-expense | SA,MG,AC | month (required, `YYYY-MM`), format | none | `IncomeExpenseReport`, or a file |
| GET | /reports/profit-loss | SA,MG,AC | year (required), format | none | `ProfitLossReport`, or a file |
| GET | /reports/arrears | SA,MG,AC | format | none | `ArrearsReport`, or a file |
| GET | /reports/occupancy | SA,MG,AC | format | none | `OccupancyReport`, or a file |

`format` is `json` (default), `pdf` or `xlsx`. The mock returns CSV for xlsx.

`/dashboard/summary` notes: KPI figures (`units`, `collections`, `outstanding`, `expiringLeases`) always describe today and the current month. Only `range`, `monthlyCollections`, `monthlyIncomeExpense` and `recentPayments` follow `from` and `to`. `monthlyIncomeExpense.incomeCents` is cash received in the month, the same basis as `IncomeExpenseReport.income.totalCents`. `topOverdueTenants` (max 5, largest `overdueCents` first), `openMaintenance` (max 5, urgent first) and `expiringLeases.upcoming` (max 10, within 90 days) are capped lists.

### 2.13 Files

| Method | Path | Roles | Query | Request body | Response |
| ------ | ---- | ----- | ----- | ------------ | -------- |
| GET | /files/{id} | PUBLIC | none | none | the stored file (the URL itself acts as the signature, see Files in section 1) |

## 3. Role matrix

Based on the Technical Proposal section 10.1. R = read, W = create and edit, S = sign or approve, own = only their own records, assigned = only assigned jobs, none = no access.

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

## 4. Business rules

All money is integer cents and all rates integer basis points. The mock implements these in `frontend/src/mocks/domain/rules.ts` and `engine.ts`, with tests in `frontend/src/mocks/__tests__/`.

### 4.1 Rent invoices

A background job runs on `BillingSettings.billingDay` (default the 25th) and creates the next month's RENT invoice for every live lease (ACTIVE, MOVE_OUT or EXPIRED that covers the period). The invoice is issued that day, sent immediately, and due on the lease's `dueDay` of the next month. It is idempotent: one RENT invoice per lease and period.

### 4.2 Annual rent increase

The new rent applies from the FIRST invoice due on or after the anniversary. The monthly job creates an invoice before its due date, so an invoice generated on the billing day for a period whose due date falls on or after the anniversary already carries the new rent (rent used for an invoice is the rent in effect on its `dueDate`). On each lease anniversary (`Lease.nextRevisionDate`) the job applies `new_rent = current_rent + round(current_rent x rate)`, where `rate` is `Lease.rentIncreaseBps` or else `BillingSettings.rentIncreaseBps` (default 1000 = 10%). It writes a `RentRevision`, updates `monthlyRentCents`, advances `nextRevisionDate` by 12 months and sends a RENT_REVISION_NOTICE.

Example: rent Rs. 85,500.00 (8550000 cents) gives a new rent of Rs. 94,050.00 (9405000 cents).

### 4.3 Late penalties

Decided defaults: grace 5 days (`penaltyGraceDays`), 1% per day (`penaltyRateBps` 100), cap 30% of the invoice amount per invoice (`penaltyCapPct` 30, null means no cap). Each day, for every RENT invoice that is more than `penaltyGraceDays` days past its due date and has an unpaid balance, the job posts one `Penalty` row (idempotent per invoice and day): `daily_penalty = round(unpaid rent x penaltyRateBps / 10000)`. The base is the unpaid RENT balance only: penalties are never part of the base (there is no compounding), so a penalty on penalty never happens and maintenance or penalty invoices never accrue. Total penalties on one invoice (waived ones included) stop at `penaltyCapPct` of the invoice `amountCents`. Each penalty posts a PENALTY debit to the ledger. Penalties are separate payable items, not part of the invoice amount.

Day count: with grace 5, day 5 after the due date is free and day 6 is the first penalty. Example: rent Rs. 100,000.00 gives Rs. 1,000.00 per day from day 6, so Rs. 5,000.00 on day 10, and the cap of Rs. 30,000.00 is reached on day 35. If the tenant pays Rs. 40,000.00 on day 8, later days charge 1% of Rs. 60,000.00 (Rs. 600.00).

### 4.4 Invoice status

Derived, never set directly except VOID (sticky). PAID when `paidCents >= amountCents`. Otherwise OVERDUE when past the due date with a balance (also when partly paid). Otherwise PARTLY_PAID when part is paid, SENT when `sentAt` is set, else DRAFT.

### 4.5 Payment allocation

`allocationMode: "AUTO"` applies the payment to open charges ordered by kind (penalties first, then rent, then maintenance), then by date ascending (oldest first), then by id. Anything left over is kept as credit (`unallocatedCents`, see 4.5.1). `"MANUAL"` uses the supplied `allocations`. Each allocation is `PENALTY` (a `Penalty` id) or `INVOICE`. The server posts a PAYMENT credit to the ledger, updates `paidCents` and statuses, issues a receipt (`RCT-YYYY-NNNNNN`) and sends a RECEIPT_ISSUED notification.

Example: open items are a Rs. 3,000.00 penalty, October rent Rs. 100,000.00 and November rent Rs. 100,000.00. A Rs. 150,000.00 payment allocates 3,000.00 to the penalty, 100,000.00 to October and 47,000.00 to November.

#### 4.5.1 Overpayment credit

Credit is applied automatically. When any new invoice is created (monthly job or manual), the server applies unallocated credit from the lease's POSTED payments to it, oldest payment first, up to the invoice amount. Each use is a `PaymentAllocation` with `creditApplied: true` that reduces the payment's `unallocatedCents` and raises its `allocatedCents`, increases the invoice `paidCents` (so it can be PAID on creation) and sets `InvoiceDetail.creditAppliedCents`. No money moves on the ledger (the credit already sits inside the running balance), so one informational `CREDIT_APPLIED` ledger row (zero debit, zero credit) is written per invoice.

#### 4.5.2 Payment reversal

`POST /payments/{id}/reverse` (SA, AC, `reasonType` MISTAKE, CHEQUE_BOUNCED or OTHER, `reason` required, at least 5 characters). In one transaction: post a `REVERSAL` ledger debit for the full payment amount, take back every allocation of the payment (including credit it had applied to later invoices, which lowers those invoices' `paidCents` and re-derives their status) so the invoice and penalty balances come back, set `Payment.status` REVERSED with `reversedAt`, `reversedById`, `reversedByName` and `reverseReason`, set the receipt `status` REVERSED (the number is never reused, the PDF is stamped REVERSED), set `unallocatedCents` to 0 and write an audit entry with action `REVERSE`. A reversed payment is no longer a source of credit. Penalties are back-filled only for `reasonType` CHEQUE_BOUNCED: for each RENT invoice the payment had cleared, one penalty per day from the day it looked paid (the payment date, or the invoice issue date for credit applied to a later invoice) up to the day before the reversal, using the normal rules (grace days, unpaid rent as the base, the per invoice cap, skip days that already have a penalty). Today is left to the daily job. MISTAKE and OTHER never back-fill. `Payment.reverseReasonType` stores the type. `DEPOSIT_ADJUSTMENT` payments and already reversed payments return 409. Reversed allocations are hidden from `InvoiceDetail.allocations`.

### 4.6 Deposit settlement

`refund = deposit - outstanding_rent - late_penalties - maintenance_charges - damage_charges`.

- `outstanding_rent`, `penalties` and `maintenance` come from the lease balance (unpaid RENT invoices, unpaid penalties, unpaid MAINTENANCE invoices).
- `damages` is the sum of move-out inspection line deductions. A line's suggested deduction is `replacementCost x missing quantity`, plus one `replacementCost` when the remaining item is DAMAGED. Staff may override a line.
- A negative result is a balance due from the tenant.

Example: deposit Rs. 200,000.00, rent due 50,000.00, penalties 10,000.00, maintenance 5,000.00, damages 12,000.00 gives a refund of Rs. 123,000.00. With a deposit of Rs. 100,000.00, rent due 120,000.00 and penalties 20,000.00 the result is minus Rs. 40,000.00, a balance due.

Workflow: lease MOVE_OUT, move-out inspection completed and signed, `POST /settlements/{leaseId}` (DRAFT), tenant and manager sign (PENDING_APPROVAL), approve (APPROVED), complete (COMPLETED).

### 4.7 Expiry and reminder notifications

Daily worker, driven by `ReminderSchedule`: PAYMENT_REMINDER `daysBeforeDue` days before the due date (0 is off), PAYMENT_DUE_TODAY when `onDueDate`, OVERDUE_NOTICE the day after the due date and then every `overdueEveryDays` days (0 sends it once), and LEASE_EXPIRY_90, LEASE_EXPIRY_60, LEASE_EXPIRY_30 at those distances from `endDate` when the matching switch is on. Each is sent on the channels for which an active template exists (EMAIL, SMS, WHATSAPP, IN_APP).

## 5. Mock limitations

- `xlsx` exports return CSV (`text/csv`, `.csv` filename).
- The property logo is stored and returned but the mock PDFs do not print it. The backend should place it in the header of generated PDFs.
- Data lives in memory and resets when the page reloads. Uploaded files are held in memory too.
- The mock refresh endpoint accepts the previous bearer token instead of a cookie. Tokens never expire.
- Any password of 4 or more characters is accepted for the demo users (`admin@rms.lk`, `manager@rms.lk`, `accountant@rms.lk`, `maintenance@rms.lk`, `tenant@rms.lk`).
- The nightly jobs are replayed over the 12 month seed. While the app runs, only the penalty accrual job is simulated (on every request, idempotent per day). Monthly invoice generation is available on demand through `POST /invoices/generate`.
- Overpayment credit is recorded on the payment (`unallocatedCents`) but not applied to later invoices.
- PDFs are generated one page plain text placeholders. The backend should render real documents.
