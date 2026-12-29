# Backend notes

Running list of API contract changes and backend decisions for Dasun. The contract itself lives in `frontend/src/lib/api/types.ts` and `docs/api-contract.md`. This file records what changed, when, and why.

## How to use this file

- After any change to `types.ts`, the mocks or `api-contract.md`, append a dated entry below (newest last).
- Keep entries short and specific. Name the endpoint or type, say what changed, and say what the backend must do.
- Record backend decisions here too (rounding rules, allocation order, permission checks, idempotency) so the mocks and the real backend stay aligned.

## Entry format

```
### YYYY-MM-DD: short title

- Type: new endpoint | changed field | new field | removed | decision
- Where: endpoint or type name, plus the files touched
- Change: what is different now
- Backend action: what Dasun needs to implement or confirm
```

## Entries

### 2026-12-02: outstanding charges endpoint for Record Payment

- Type: new endpoint
- Where: `GET /leases/{id}/outstanding-charges`, type `OutstandingCharge` (types.ts, services/leases.ts, mocks/server/handlers/portfolio.ts, mocks/domain/rules.ts, api-contract.md section 2.5)
- Change: returns every unpaid penalty and unpaid, non-void invoice balance on a lease, already sorted in AUTO allocation order (penalties, rent, maintenance, then oldest date, then id). Record Payment uses it to show outstanding items and to preview allocation before confirming.
- Backend action: implement with the same eligibility as `POST /payments` (same rows that AUTO allocation and MANUAL validation accept) so the preview always matches the result. Access SA, MG, AC, TN with the usual tenant lease scoping.

### 2026-12-02: seed lease with an upcoming rent revision

- Type: decision
- Where: mocks/seed/build.ts (lease index 7), mocks/__tests__/seed.test.ts
- Change: one seeded lease is now a 24 month term whose first anniversary is 10 days away, so the rent revision screens always have an upcoming revision. Mock data only, no contract change.
- Backend action: none. Reminder of the rule the screens rely on: only ACTIVE leases are revised, and a lease that ends before its anniversary is never revised.

### 2026-12-03: maintenance photos, assign picker and invoice line items

- Type: new endpoint, new field
- Where: `POST /maintenance-jobs/{id}/photos`, `GET /maintenance-staff`, `MaintenanceJobDetail.photos`, `MaintenanceStaff` (types.ts, services/maintenance.ts, mocks/server/handlers/operations.ts, mocks/domain/db.ts, api-contract.md section 2.7)
- Change: jobs can carry photos (multipart `file`, images only, one per call, SA, MG and the assigned MT). The detail response lists them oldest first. `GET /maintenance-staff` returns `{ id, name }` for active MAINTENANCE users because `GET /users` is Super Admin only and a Manager must be able to assign jobs.
- Backend action: implement both, store photos like other uploads and serve them through the signed file URL. Photos stay addable after completion but not on a cancelled job.

### 2026-12-03: invoice line items for maintenance invoices

- Type: new field, decision
- Where: `InvoiceDetail.lineItems`, `InvoiceLineItem` (types.ts, mocks/domain/engine.ts `generateMaintenanceInvoice`, mocks/server/handlers/billing.ts, mocks/domain/db.ts, api-contract.md sections 2.6 and 2.7, features/billing invoice detail)
- Change: decided that maintenance invoices need line items. A tenant is billed for labour and materials, so the invoice must show what they pay for, and costs lock once an invoice exists so a snapshot is safe. `lineItems` is a snapshot of the job cost lines (type, description, quantity, unit cost, total) taken when the invoice is generated and is empty for RENT and PENALTY invoices. `Invoice.amountCents` stays the single source of the amount and equals the sum of the line totals. No change to the list endpoint or to `CreateInvoiceRequest`.
- Backend action: persist the snapshot in an invoice lines table written in the same transaction as the invoice, return it on `GET /invoices/{id}`, and include the lines in the invoice PDF.

### 2026-12-03: expense category update and delete, recurring expense rule

- Type: new endpoint, decision
- Where: `PATCH /expense-categories/{id}`, `DELETE /expense-categories/{id}`, `UpdateExpenseCategoryRequest` (types.ts, services/expenses.ts, mocks/server/handlers/operations.ts, api-contract.md section 2.8), seed categories (mocks/seed/catalog.ts)
- Change: categories can be renamed, can have `recurringDefault` toggled and can be deleted while unused (409 otherwise, 409 on a duplicate name). A rename updates `categoryName` on existing expenses. The seeded categories are now Common Area Maintenance, Taxes, Salaries, Utilities, Security, Cleaning, Repairs and Other (Repairs is kept because completing a non chargeable job posts to it). Recurring rule written down in the contract: an expense with `recurring: true` is a monthly commitment. On the 1st of each month the backend re-posts the most recent expense of each category and vendor pair while that expense has `recurring: true`, and setting the latest copy to `recurring: false` ends the series. `recurringDefault` only prefills the form switch.
- Backend action: implement the endpoints, seed the same category names, and run the monthly recurring job idempotently (never post twice for the same month, category and vendor).

### 2026-12-03: inventory item photos and move-out prefill

- Type: new endpoint, new field, decision
- Where: `POST /inventory-items/{id}/photos`, `InventoryItem.photos` (types.ts, services/inventory.ts, mocks/server/handlers/operations.ts, mocks/seed/build.ts, mocks/domain/engine.ts `createInspection`, api-contract.md section 2.9)
- Change: inventory items carry reference photos (multipart `file`, images only, 422 otherwise, SA, MG and MT). `CreateInventoryItemRequest` does not include photos. A MOVE_OUT inspection now copies its lines from the latest move-in inspection of the lease (found quantity becomes `quantityExpected` and `quantityFound`, found condition becomes `condition`) instead of from the current inventory. It falls back to the inventory when there is no move-in.
- Backend action: store item photos like other uploads and return them oldest first on every inventory response. Build move-out lines from the move-in so the deduction rule (`replacementCost x missing quantity`, plus one for a DAMAGED item that remains) measures loss since move-in.

### 2026-12-03: approval closes the lease in the UI

- Type: decision
- Where: features/settlements (approve action), api-contract.md section 2.10
- Change: no endpoint changes. The screen calls `POST /settlements/{id}/approve` and then `POST /settlements/{id}/complete` as one user action for SA and MG, so the lease closes and the unit becomes VACANT on approval. If complete fails, the settlement stays APPROVED and the screen offers Complete on its own (SA, MG, AC).
- Backend action: keep approve and complete as separate idempotent-safe calls. Completing twice must return 409, never post the deposit adjustment twice.

### 2026-12-03: replacement cost on inspection lines

- Type: new field
- Where: `InspectionLine.replacementCostCents` (types.ts, mocks/domain/engine.ts `createInspection`)
- Change: each inspection line carries the replacement cost of one unit of the item, copied from the inventory item when the inspection is created. The inspection wizard uses it to preview the suggested deduction while the inspector changes quantity or condition, using the same rule as the server (`replacementCost x missing quantity`, plus one for a DAMAGED item that remains).
- Backend action: copy the cost onto the line when the inspection is created so later inventory price edits do not change an open or signed inspection. The server stays the authority: it recalculates `deductionCents` on every line update unless `deductionCents` is sent.

### 2026-12-03: seed consistency for settlements and inspections

- Type: decision
- Where: mocks/seed/build.ts (mock data only, no contract change)
- Change: a lease whose move-out inspection is still IN_PROGRESS no longer has a DRAFT settlement (B-303). The demo tenant's move-in inspection is COMPLETED with only the manager signature, so it waits on the tenant.
- Backend action: a settlement may only be calculated after the move-out inspection is COMPLETED. Reject calculate with 409 while the inspection is SCHEDULED or IN_PROGRESS.

### 2026-12-04: reports, reminder schedule and property profile

- Type: new endpoints and fields
- Where: types.ts (`OccupancyReport`, `ReminderSchedule`, `Property.contactEmail`, `Property.logo`), api-contract.md sections 2.2, 2.3, 2.11, 2.12, mocks/server/handlers (admin, portfolio, comms), mocks/domain (analytics, engine, db)
- Change: `GET /reports/occupancy` (units by status, by block, units not let, 12 month trend, rent not earned) with pdf and xlsx export. `GET|PUT /settings/reminders` replaces `BillingSettings.reminderDaysBeforeDue` (removed) and adds on due date, overdue repeat and the 90, 60, 30 day lease expiry switches. `Property` gains `contactEmail` (required on create) and `logo`, set with `POST /properties/{id}/logo`.
- Backend action: implement the three additions, make the daily worker read the schedule, render the logo in PDF headers, and send existing clients `reminderDaysBeforeDue` migrated into `daysBeforeDue`.

### 2026-12-04: template placeholders are snake_case

- Type: breaking change
- Where: `NotificationTemplate.body` and `subject`, api-contract.md section 2.11
- Change: placeholders are now `{{tenant_name}}`, `{{unit_no}}`, `{{due_date}}`, `{{invoice_no}}`, `{{effective_date}}`, `{{old_rent}}`, `{{new_rent}}`, `{{end_date}}`, `{{receipt_no}}` (`amount`, `days`, `status`, `outcome` and `refund` are unchanged). `NotificationTemplate.variables` lists the snake_case names.
- Backend action: store and render snake_case placeholders. Migrate existing templates from camelCase.

### 2026-12-04: in app alerts seeded for every role

- Type: mock data only, no contract change
- Where: mocks/seed/build.ts
- Change: in app notifications are now seeded for maintenance staff and tenant logins too (tenant ones carry `tenantId`), so the top bar bell has content for every role. `GET /notifications?channel=IN_APP&mine=true` already returns only the signed in user alerts.
- Backend action: none beyond the existing `mine` filter.

### 2026-12-04: tenant portal endpoints and bank details

- Type: new endpoints and fields
- Where: types.ts (`BankDetails`, `Property.bank`, `PaymentInfo`, `UpdateMyContactRequest`, `NotificationPreferences`), api-contract.md section 2.3 and maintenance photos, mocks/server/handlers (portfolio, operations), mocks/domain/db.ts
- Change: `Property.bank` holds the rent account (editable by SA and MG with PATCH /properties/{id}). `GET /property/payment-info` gives every role the property name, contact and bank details, so tenants never read the full property. `GET|PATCH /me/tenant` lets a tenant read and change only their phone, email and WhatsApp. `GET|PUT /me/notification-preferences` stores per channel switches (email, sms, whatsapp). The sender must skip a switched off channel for that tenant, in app alerts always go out. `POST /maintenance-jobs/{id}/photos` now also accepts TENANT, only on a request they raised.
- Backend action: add the four tenant self service routes and the bank columns, scope them to the signed in tenant, and honour the preferences in the notification sender.

### 2026-12-04: second demo tenant with overdue rent

- Type: mock data only, no contract change
- Where: mocks/seed/build.ts
- Change: added the demo login `tenant2@rms.lk` (any password of 4 or more characters). Their lease is a DELINQUENT profile with overdue invoices and accrued penalties, and it is moving out, with a move out inspection signed by both sides and a DRAFT deposit settlement signed only by the manager, so it waits on the tenant signature.
- Backend action: none. Useful as a staging fixture for the due state of the tenant portal.

### 2026-12-04: payment reversal

- Type: new endpoint, new fields
- Where: `POST /payments/{id}/reverse`, `ReversePaymentRequest`, `Payment.status` and `reversedAt`, `reversedById`, `reversedByName`, `reverseReason`, `Receipt.status`, `PaymentStatus`, `ReceiptStatus`, audit action `REVERSE` (types.ts, services/payments.ts, mocks/domain/engine.ts `reversePayment`, mocks/server/handlers/billing.ts, api-contract.md sections 2.6 and 4.5.2, features/billing receipt detail and reverse dialog)
- Change: decided by Dunith (D15). SA and AC reverse a payment with a reason of at least 5 characters. Posts a REVERSAL ledger debit for the full amount, undoes every allocation (including credit it applied to later invoices) so invoice and penalty balances come back, sets the payment and its receipt to REVERSED (receipt stamped REVERSED, number kept), writes an audit row. 409 when already reversed or the method is `DEPOSIT_ADJUSTMENT`. Reversed allocations are hidden from `InvoiceDetail.allocations`.
- Backend action: implement in one transaction with the lease row lock, add the status columns and the `REVERSE` audit value, stamp the receipt PDF, hide reversed allocations on invoice detail. Do not back fill penalties.

### 2026-12-04: overpayment credit is applied automatically

- Type: decision, new fields
- Where: `PaymentAllocation.creditApplied`, `InvoiceDetail.creditAppliedCents`, ledger type `CREDIT_APPLIED` (types.ts, mocks/domain/engine.ts `applyCredit`, mocks/server/handlers/billing.ts, api-contract.md section 4.5.1, features/billing invoice detail, features/leases ledger filter)
- Change: decided by Dunith (D3). When an invoice is created, unallocated credit on the lease's POSTED payments is applied to it, oldest payment first. Each use is an allocation row with `creditApplied: true` on the original payment (its `unallocatedCents` shrinks). The ledger gets one informational `CREDIT_APPLIED` row (zero debit and credit). Invoice detail shows a "Credit applied" line.
- Backend action: apply credit inside the invoice creation transaction, add the allocation flag and ledger type. Credit goes to invoices only, never penalties.

### 2026-12-04: rent revision applies from the first invoice due on or after the anniversary

- Type: decision, mock fix
- Where: mocks/domain/engine.ts `rentOnDate` and `generateInvoices`, api-contract.md section 4.2, mocks/__tests__/decisions.test.ts
- Change: decided by Dunith (D1). The rent billed on an invoice is the rent in effect on its due date, so the invoice created on the billing day before the anniversary already carries the new rent. The mock used to bill the old rent for one more cycle. The daily revision job still records the `RentRevision` on the anniversary. No contract shape change.
- Backend action: compute the invoice amount from the rent in effect on `dueDate` (apply pending revisions on the fly, do not persist them), keep the daily job unchanged. Boundary: anniversary on the due date uses the new rent, the day after uses the old.

### 2026-12-04: penalty defaults and no compounding

- Type: changed field, removed, decision
- Where: `BillingSettings.penaltyCompounding` removed, defaults changed (types.ts, mocks/domain/db.ts `DEFAULT_SETTINGS`, mocks/domain/rules.ts `penaltyForDay`, mocks/domain/engine.ts `accruePenalties`, mocks/server/handlers/admin.ts, features/settings Rates and Rules, features/penalties preview, api-contract.md section 4.3)
- Change: decided by Dunith (D2). Defaults are grace 5 days, 1% per day (100 bps), cap 30% of the invoice amount per invoice. Day 5 is free, day 6 is the first penalty. Simple only: the base is the unpaid rent, never penalties, so `penaltyCompounding` is removed from `BillingSettings` and from `PUT /settings/billing`. Waived penalties count toward the cap. The cap is still nullable.
- Backend action: remove the compounding column, seed the new defaults, use the shared `penaltyForDay` rule (ported with its tests: day 5 free, day 6 first, cap reached, partial payment lowers the base). Existing clients drop the field.

### 2026-12-04: terminate sets the unit to MOVING_OUT

- Type: new enum value, decision
- Where: `UNIT_STATUSES` gains `MOVING_OUT` (types.ts, mocks/domain/engine.ts `startMoveOut`, mocks/domain/analytics.ts, status badge, units filter, api-contract.md sections 2.4 and 2.10)
- Change: decided by Dunith (D24). `POST /leases/{id}/terminate` sets the unit to MOVING_OUT, settlement completion sets it VACANT. Occupancy figures and the dashboard count MOVING_OUT as occupied (a tenant is still in and paying). `GET /units?status=MOVING_OUT` is valid.
- Backend action: add the enum value, set it on terminate, clear it on completion, count it as occupied in occupancy, and treat it like OCCUPIED when rejecting a second live lease.

### 2026-12-04: reset password and set password pages

- Type: new endpoint, new type
- Where: `POST /auth/set-password`, `SetPasswordRequest`, `POST /auth/reset-password` (410 `TOKEN_INVALID`), pages `/reset-password` and `/set-password` (types.ts, services/auth.ts, mocks/server/handlers/admin.ts, api-contract.md section 2.1, features/auth)
- Change: decided by Dunith (D7). The reset link from the forgot password email opens `/reset-password?token=...`, the invite email for a new user opens `/set-password?token=...`. Both take a new password (at least 8 characters, confirmed) and return 204, or 410 `TOKEN_INVALID` when the token is expired or already used (the page then offers a new link). Reset tokens last 1 hour, invite tokens 7 days, both single use. The mock accepts the fixed demo tokens `demo-reset` and `demo-invite` and shows them in demo mode.
- Backend action: issue and email the tokens (hashed in `PasswordResetToken` with a `kind`), consume them once, revoke refresh tokens after a reset, and send the invite when `POST /users` succeeds. A user cannot sign in until a password is set.

### 2026-12-04: mock fixes for settlement, messages and manual sends

- Type: decision, mock fix
- Where: mocks/domain/engine.ts `calculateSettlement`, mocks/domain/db.ts `renderTemplate` and `channelAllowed`, mocks/server/handlers/comms.ts, api-contract.md sections 2.10 and 2.11
- Change: (1) `POST /settlements/{leaseId}` now returns 409 until the move-out inspection is COMPLETED or SIGNED (also when there is none). (2) Message previews and sends render any date value as "02 Dec 2026", never ISO. (3) `POST /notifications/send` respects tenant channel preferences (D10): 422 with `errors.channel` when the channel is switched off, in app is always allowed.
- Backend action: enforce the same three rules.

### 2026-12-04: critical notices always go by email

- Type: decision
- Where: mocks/domain/db.ts (`CRITICAL_EVENTS`, `channelAllowed`), mocks/server/handlers/comms.ts, features/portal profile (notification preferences note), api-contract.md sections 2.3 and 2.11, `__tests__/decisions.test.ts`
- Change: decided by Dunith (D10, refined). `OVERDUE_NOTICE`, `RENT_REVISION_NOTICE` and `SETTLEMENT_STATEMENT` are critical: they are always sent by email even if the tenant switched email off, while their SMS and WhatsApp copies still respect preferences. Applies to automated and manual sends. The tenant preferences screen shows "Important notices about overdue rent, rent changes and your deposit are always sent by email." No shape change.
- Backend action: in the notification sender, skip the email preference check for those three events only. Keep the 422 for a manual send on a switched off channel unless it is email for a critical event.

### 2026-12-04: payment reversal reason types and penalty backfill

- Type: new field, decision
- Where: `ReversePaymentRequest.reasonType` (required), `Payment.reverseReasonType`, `REVERSAL_REASON_TYPES` (types.ts, mocks/domain/engine.ts `reversePayment` and `backfillPenalties`, mocks/server/handlers/billing.ts, features/billing reverse dialog, api-contract.md sections 2.6 and 4.5.2, `__tests__/decisions.test.ts`)
- Change: decided by Dunith (D15, refined). The reverse request now carries `reasonType` MISTAKE, CHEQUE_BOUNCED or OTHER next to the free text `reason`. CHEQUE_BOUNCED backfills late penalties for each RENT invoice the payment had cleared, one per day from the day it looked paid up to the day before the reversal, respecting grace days, the unpaid rent base, the per invoice cap and existing penalty days. The other types never backfill. Breaking change for callers of the earlier endpoint: `reasonType` is now required (422 without it).
- Backend action: add the column and enum, require `reasonType`, run the backfill in the reversal transaction (idempotent on `(invoiceId, date)`), audit the type with the reason.


### 2026-12-09: backend foundation decisions

- Type: decision
- Where: `backend/` (slice 0, branch `feature/be-foundation`), handover section 10
- Change: Dasun settled the backend-owned decisions with the handover defaults. D13: UUID ids. D14: money stays `NUMERIC(12,2)`, converted to integer cents only in `backend/src/common/money/money.ts`. D6: fixed role checks per endpoint from the role matrix, `RoleRecord.permissions` stays editable but informational. D12: signed file URLs served by the API, local disk in development, S3 or R2 in production (MinIO dropped because its images are no longer published). D17: rate limiting plus lockout after 5 failed logins for 15 minutes (429 `TOO_MANY_ATTEMPTS`), no 2FA in v1. D22: no penalty back fill for missed job days, `generate-invoices` self heals. Refresh token in an HTTP-only cookie as in handover 2.4. Until the owners answer, the backend also follows the recommended defaults for D4, D5, D8, D9, D16, D18, D19, D20, D25 to D29. D23 (`hasAgreement`) waits for Dunith because it changes `types.ts`.
- Backend action: none for the frontend. Contract unchanged. The backend keeps a copy of `types.ts` in `backend/src/contract/types.ts`, checked in CI with `pnpm contract:check`, so any contract change must run `pnpm contract:sync` in `backend/`.

### 2026-12-09: backend slices 1 and 2 live, small behaviour notes

- Type: decision
- Where: `backend/` (auth, users, settings, properties, units, tenants, leases, files), branch `feature/be-foundation`
- Change: auth, users, roles, audit logs, settings, property, units, tenants, leases, agreements and `/files/{id}` now run against Postgres and were checked in the browser with `NEXT_PUBLIC_USE_MOCKS=false`. Behaviour worth knowing on the frontend: (1) `POST /leases/{id}/renew`, `POST /leases/{id}/terminate` and `POST /properties/{id}/logo` answer 200 like the mock, uploads that create a record answer 201. (2) `Unit.sizeSqft` is stored as a whole number, a decimal size is rounded. (3) Uploads are checked by content: a file named `.pdf` that is not a PDF gets 422 with `errors.file`. (4) Download responses carry `filename="..."` (ASCII) plus `filename*` (UTF-8), so `saveFile` keeps working. (5) The login endpoints are limited to 20 requests a minute per IP (`AUTH_RATE_LIMIT_PER_MINUTE`).
- Backend action: none. No contract change.

### 2026-12-09: backend slice 3 (billing and dashboard) live

- Type: decision
- Where: `backend/src/billing`, `backend/src/dashboard`, `backend/prisma/seed/history.ts`, branch `feature/be-foundation`
- Change: invoices, payments, receipts, penalties, `leases/{id}/balance`, `leases/{id}/outstanding-charges`, `leases/{id}/ledger` and `dashboard/summary` now run against Postgres and were checked in the browser (record payment, receipt, reverse, manual invoice, PDFs, waiver, tenant invoices). The seed replays 13 months through the same billing engine the API uses, so ledgers always equal the open charges minus credit. Behaviour worth knowing: (1) `POST /invoices/generate` answers 200 with `{period, created, skipped}`. (2) Collected, income and recent activity leave out reversed payments as well as `DEPOSIT_ADJUSTMENT` (the money never arrived), the mock counted reversed ones. (3) A manual RENT invoice for a period that already has a live rent invoice is 409. (4) `POST /payments` rejects a `paidAt` in the future (422 `errors.paidAt`) and duplicate MANUAL targets (422 `errors.allocations`). (5) Penalty waive reasons need at least 5 characters, as the handover says (the mock accepted 2). (6) PDFs are simple one page documents for now, named `invoice-<number>.pdf` and `receipt-<number>.pdf`. (7) Invoice status filters follow the derived status for today, so an invoice turns OVERDUE in lists the day after its due date even before the nightly job runs.
- Backend action: none. No contract change.

### 2026-12-10: backend slice 5 (notifications) live

- Type: decision
- Where: `backend/src/notifications`, `backend/prisma/seed/catalog.ts`, `backend/prisma/seed/history.ts`, branch `feature/be-foundation`
- Change: `GET /notifications`, `POST /notifications/read-all`, `POST /notifications/{id}/read`, `POST /notifications/send` and the three `/notification-templates` endpoints now run against Postgres and were checked in the browser (template editor with live preview and save, staff and tenant bells, mark one and mark all read, delivery log, receipt alert linking to the receipt). Decisions and behaviour worth knowing:
  1. D9, recommended default taken: an IN_APP template is seeded for every tenant event, 24 templates in total, so tenants with a login get an in app copy of each of their messages. Staff alerts will come from maintenance (new request for managers, job assigned for the technician) in slice 6. The seed also adds a few demo staff alerts, like the mock.
  2. Rows start QUEUED and a dispatcher delivers them after the commit. Email goes through the mail log driver, SMS and WhatsApp are written to the server log until the client has provider accounts (D11). A failing provider is retried, the third failure marks the row FAILED with `failureReason`. In app rows are SENT the moment they exist.
  3. `RECEIPT_ISSUED` is sent when a payment is recorded (not for deposit adjustments). The reminder, due today, overdue and lease expiry logic follows handover 7.3 and is shared with the daily jobs (slice 4). The seed replays it for the last 75 days, about 390 rows.
  4. A dedupe key per (event, related entity, channel, date) means a retried job never sends twice. Manual sends have no dedupe key.
  5. `POST /notifications/read-all` always works on the caller's own in app inbox, whatever `mine` says. `POST /notifications/{id}/read` is allowed for the recipient only: a tenant on their own rows, staff on rows addressed to them (403 otherwise). Reading an email or SMS row sets `readAt` but keeps its delivery status. Only in app rows become READ.
  6. Maintenance staff always get only their own in app alerts, with or without `mine`.
  7. A manual send for a tenant without a login on IN_APP is 422 `errors.channel`.
  8. The template preview uses the tenant with the oldest open invoice, so invoice placeholders show real values. It falls back to any active tenant.
- Frontend note: the delivery log loads one page of `MAX_PAGE_SIZE` rows and searches in the browser. With about 10 messages a day it will only show the latest 500 after a couple of months. Worth moving search, filters and paging to the API (`search`, `channel`, `status` and `page` are already supported) before go live.
- Backend action: none. No contract change.

### 2026-12-10: backend slice 4 (scheduled jobs and rent revisions) live

- Type: decision
- Where: `backend/src/jobs`, `backend/src/rent-revision`, branch `feature/be-foundation`
- Change: `GET /rent-revisions`, `GET /leases/{id}/rent-revisions`, `POST /leases/{id}/rent-revisions` and `GET /rent-revisions/{id}/notice/pdf` now run against Postgres and were checked in the browser (applied revisions, notice download for staff and the tenant, lease detail history). The nightly jobs of handover 5 run on BullMQ with cron in Asia/Colombo: `sync-statuses`, `generate-invoices`, `accrue-penalties`, `rent-revision`, `lease-expiry-alerts` and `payment-reminders`, plus message delivery every minute. `pnpm job:run <name> --date=YYYY-MM-DD` replays any day. Behaviour worth knowing:
  1. Every run is logged in `JobRun` per (job, date). A date that already succeeded is skipped, a failed one is retried by the queue (5 attempts, exponential backoff), and every job is idempotent, so a rerun never duplicates money records or messages.
  2. `generate-invoices` acts on any day from the billing day to the end of the month, so a missed night heals itself. It also bills a lease created after the billing day on the next run.
  3. `sync-statuses` persists OVERDUE invoices and EXPIRED leases (ACTIVE with `endDate` before today). Lists already reported both as derived values.
  4. Admin override (`POST /leases/{id}/rent-revisions`): the effective date must be today or earlier (422 `errors.effectiveDate` "Choose today or an earlier date"), after the lease start and up to its end. Reason: the override changes `monthlyRentCents` straight away, as in the mock, so a future date would bill the new rent before it applies and break D1. If the client needs scheduled overrides, that needs a small schema change, please raise it. The rate must be 1 to 10,000 bps (the mock allowed 0). A second revision on the same date is 409, a lease that is not ACTIVE is 409. The yearly anniversary is not moved.
  5. `RentRevision.noticeDocument` is always set: its `url` is the absolute notice PDF endpoint and `sizeBytes` is 0 because the PDF is rendered on request from the stored revision.
  6. Failed job alert (D9): the contract has no notification event for it, so a job that exhausts its retries emails the super admins directly and does not create an in app row. An in app alert needs a new `NotificationEvent` value (for example `JOB_FAILED`) in `types.ts`, please add it if you want one.
  7. Not built yet: `recurring-expenses` (slice 6), `monthly-statements` (with the statement report, slice 7) and `backup` (deployment, outside the API).
- Backend action: none. No contract change.

### 2026-12-10: backend slice 6 (maintenance and expenses) live

- Type: decision
- Where: `backend/src/maintenance`, `backend/src/expenses`, `backend/src/jobs`, `backend/prisma/seed/operations.ts`, branch `feature/be-foundation`
- Change: every `/maintenance-jobs`, `/maintenance-staff`, `/expense-categories` and `/expenses` endpoint of contract sections 2.7 and 2.8 now runs against Postgres and was checked in the browser (manager creates a chargeable job, adds labour and material, starts and completes it, the tenant invoice shows both lines; the technician opens the job on a phone; the tenant sends a request; the accountant adds an expense and a category, a duplicate name shows "This category already exists"). The `recurring-expenses` job runs at 02:00 on the 1st of each month. Behaviour worth knowing:
  1. Status changes through `PATCH` follow handover 4.7: REQUESTED to APPROVED or CANCELLED, APPROVED to IN_PROGRESS or CANCELLED, IN_PROGRESS to CANCELLED. Anything else is 409 with a readable message. `status: COMPLETED` in a PATCH is 422 (use `POST /complete`). Assigning a technician to a REQUESTED job moves it to APPROVED. Moving to APPROVED without a technician is 422 `errors.assignedToId`. COMPLETED and CANCELLED jobs cannot be edited (409).
  2. Maintenance staff may change the status of their own jobs, add and remove costs, upload photos and complete. Changing the assignee or the chargeable flag, or cancelling, is 403 for them.
  3. Tenants may report only on the unit of their own live lease (403 otherwise). Their requests are always REQUESTED, never chargeable and never assigned, whatever the body says. A tenant may add photos only to their own requests.
  4. Completing a chargeable job with a lease and costs issues the MAINTENANCE invoice (due 14 days later, one `lineItems` row per cost line, in entry order). A non chargeable job with costs posts one "Repairs" expense: vendor is the technician's name (or "Contractor"), description `MJ-2026-0001 Leaking tap (unit A-101)`. Costs may still be added after completing until an invoice exists, then `POST /invoice` bills them.
  5. D18: voiding a maintenance invoice clears the job's `invoiceId`, so costs unlock and the job can be billed again.
  6. Messages: a tenant request alerts every manager in app ("New maintenance request"), an assignment alerts the technician ("New job assigned"), and the tenant of the job's lease gets `MAINTENANCE_UPDATE` when the job is assigned, started, completed or cancelled.
  7. Recurring expenses follow handover 4.8 exactly. A run on any day posts the copy dated the 1st of that month, so a missed 1st heals on the next run (`pnpm job:run recurring-expenses --date=...`).
  8. Expense category not found on create or update is 404 "Category not found", like the mock.
  9. Seed (handover 9.5): 29 jobs (21 completed, 3 in progress, 1 approved, 3 requested, 1 cancelled) replayed inside the billing history, including 4 tenant damage jobs whose invoices are paid, and 81 expenses (12 months of the five recurring series, 3 quarterly rates, the insurance premium, 17 Repairs from completed jobs).
- Backend action: none. No contract change.

### 2026-12-10: backend slice 7 (reports and monthly statements) live

- Type: decision
- Where: `backend/src/reports`, `backend/src/jobs`, `backend/src/documents/simple-pdf.ts`, branch `feature/be-foundation`
- Change: the five `/reports/*` endpoints of contract 2.12 now run against Postgres, in JSON, PDF and a real Excel file, and were checked in the browser (every report screen renders and both export buttons download; the tenant downloads a monthly statement PDF on a phone). The `monthly-statements` job runs at 06:00 on the 1st of each month. Behaviour worth knowing:
  1. Definitions follow handover 4.11 and share the dashboard's queries, so the income report, the P&L and the dashboard charts always agree. Income is cash received in the month split by what the allocations paid, deposit adjustments excluded (D8).
  2. `format=xlsx` is a real .xlsx (not CSV like the mock): a bold, frozen header row and money as numbers in rupees with a `#,##0.00` format, so totals work in Excel. Profit and loss has a second sheet with expenses by category, occupancy has three sheets (by block, units not let, trend).
  3. PDFs are the simple built in layout (paged, with "Page 1 of 3") until the Puppeteer templates replace them. Filenames: `statement-<unit>`, `income-expense-<month>`, `profit-loss-<year>`, `arrears-<date>`, `occupancy-<date>`.
  4. Tenant statement: a `from` after `to` is 422 `errors.from`. A tenant asking for someone else's lease is 403, an unknown lease 404.
  5. Arrears puts PENALTY type invoices with the penalties column (they are penalties), and buckets rent and maintenance invoices by days past their due date.
  6. Monthly statements: for every live lease, last month's statement PDF is stored as a file and `MONTHLY_STATEMENT` is sent. The email body gets a download link line under the template text ("Statement for Nov 2026: <link>") because the log mail driver has no attachments yet. A lease already sent for the period is skipped, so a rerun stores and sends nothing new.
- Backend action: none. No contract change.

### 2026-12-10: backend slice 8 (inventory, inspections and deposit settlements) live

- Type: decision
- Where: `backend/src/inventory`, `backend/src/settlements`, `backend/prisma/seed/inspections.ts`, branch `feature/be-foundation`
- Change: every `/inventory-items`, `/inspections` and `/settlements` endpoint of contract 2.9 and 2.10 now runs against Postgres and was checked in the browser (tenant2 signs the A-304 settlement on a phone, the manager approves and closes it, A-103 is completed with the separate Complete action, the demo tenant signs their move-in inspection, the technician opens the B-303 move-out on a phone). Behaviour worth knowing:
  1. Worked examples 4.10 A (refund `12300000`) and B (balance due `-4000000`) pass as e2e tests. Two complete calls at the same moment give one 200 and one 409, and the deposit is posted once.
  2. **Deviation from 4.10 step 3, please confirm (Dunith):** when there is a refund, completion posts a credit "Security deposit balance returned" just before the debit "Deposit refund paid to tenant", both of `refundCents`. The deposit is held outside the ledger, so without the credit a refunded lease closed showing the refund as owed (A-501 ended at +Rs. 125,000.00). With it, a fully settled lease ends at Rs. 0.00. A balance due lease is unchanged (no refund rows). It adds one ledger row compared with the mock.
  3. Completion sets the unit VACANT only when no other live lease holds it, and the tenant FORMER only when they have no other live lease (the edge case in 4.10).
  4. Inspection lines are ordered by category (furniture, appliance, fixture, fitting, key, as the enum), then name. A move-out starts from what the latest move-in found. On a move-out the deduction is recalculated from the snapshot replacement cost when the quantity or condition changes, unless `deductionCents` is sent. On a move-in deductions stay 0.
  5. Signatures must be a PNG or JPEG data URL (422 `errors.imageDataUrl` "Draw a signature first" otherwise). The image, its SHA-256, the IP and the user agent are stored.
  6. The settlement email (`SETTLEMENT_STATEMENT`) carries a link line to the stored statement PDF under the template text, like the monthly statements.
  7. **Frontend nit (Dunith):** the inspection screen calls `GET /inspections/{id}/compare` for MAINTENANCE users, which the contract (and the mock) answers with 403. The screen copes, but it could skip the call for that role.
  8. Seed (handover 9.3 and 9.5): 590 inventory items, 17 inspections (12 move-ins, tenant 0's waiting on their signature; 5 move-outs, B-303 still IN_PROGRESS), 4 settlements: A-501 and B-102 COMPLETED through the real engine during the history replay, A-103 APPROVED, A-304 DRAFT signed by the manager only. Inspection photos and signatures are real small PNG files.
- Backend action: none. No contract change.

### 2026-12-10: backend slice 9 (hardening) live

- Type: decision
- Where: `backend/src/backup`, `backend/src/documents`, `backend/src/auth`, `backend/src/config/env.ts`, `backend/test/endpoints.e2e-spec.ts`, branch `feature/be-foundation`
- Change: handover 12.2 slice 9. Behaviour worth knowing:
  1. Rate limits: the auth routes keep `AUTH_RATE_LIMIT_PER_MINUTE` per route and IP. Every other route now has `API_RATE_LIMIT_PER_MINUTE` (default 600) per IP across all routes. Both answer 429 `TOO_MANY_ATTEMPTS` before authentication runs. `/health` is exempt.
  2. Every PDF (invoices, receipts, notices, inspections, settlements, statements, reports) now has a letterhead: the property logo (PNG or JPEG, transparency kept), the property name in bold, address and contact lines, an amber rule, and the property name in the footer. An SVG logo cannot be embedded in a PDF, so it prints the name only. **Frontend note (Dunith):** the settings logo upload could suggest PNG for this reason.
  3. Backups: the `backup` job runs at 03:00 and writes an encrypted archive (database dump plus every stored file plus a checksum manifest), kept 30 days. `pnpm backup:restore` verifies or unpacks one. Tested end to end: a restore into a scratch database matched the live counts. The production image needs `pg_dump` and a `BACKUP_ENCRYPTION_KEY` of 32 characters or more (the API refuses to start in production without it).
  4. Swagger is off in production unless `API_DOCS_ENABLED=true`.
  5. `pnpm seed:reset` now also clears the local storage folder, so files no longer pile up across reseeds.
  6. Performance: every list endpoint answers a 500 row page in under 0.11 s on the seeded data.
  7. Security review: helmet, strict validation, signed file URLs, the SVG sandbox, the httpOnly refresh cookie and pinned JWT algorithm were confirmed. `pnpm audit` overrides for `unzipper` and `uuid` (used by exceljs). Three build time advisories remain inside prisma and exceljs tooling, none reachable at runtime.
  8. Tests: `test/endpoints.e2e-spec.ts` reads every row of `docs/api-contract.md` (125 endpoints), checks the app serves exactly that set, and checks the role column for each: no token is 401 (except public routes), a role not listed is 403, a listed role is never 401, 403 or 500. A second part checks scoping: a tenant gets 403 on 26 routes holding another tenant's records and never sees them in 12 lists, while the owner reaches them; a technician sees only their own jobs.
- Backend action: none. No contract change.

### 2026-12-18: S3 and R2 file storage live

- Type: decision
- Where: `backend/src/files/object-store.ts`, `backend/src/files/storage.service.ts`, `backend/src/backup`, `backend/prisma/seed.ts`, branch `feature/be-go-live`
- Change: `STORAGE_DRIVER=s3` now works (D12). Behaviour worth knowing:
  1. One storage interface (local folder or S3 compatible bucket) is used by uploads, signed downloads, the PDF logo, the seed, the nightly backup and the restore command, so both drivers behave the same.
  2. The API checks the bucket at startup and refuses to start with a clear message if it is not reachable, instead of failing on the first upload.
  3. Settings for Cloudflare R2 and AWS S3 are documented in `.env.example`. Setting only one of the two keys is refused. Leaving both empty uses the AWS default credentials (for example an instance role).
  4. Backups stream every object from the bucket into the archive. `pnpm backup:restore <file> --to-storage` uploads the files back into whichever store is configured.
  5. `pnpm seed:reset` writes demo files through the same store and only removes keys the app writes (`seed/...` and `YYYY-MM/...`), never other objects in a shared bucket.
  6. `docker compose up -d` also starts an S3 test server (adobe/s3mock) on port 9090 with buckets `rms` and `rms-test`. CI runs the new S3 e2e test against the same image.
  7. Checked by hand: seeding into the bucket (156 objects for 156 File rows), a backup from the bucket, and a restore of all 156 files into a fresh store.
- Backend action: none. No contract change.

### 2026-12-18: email over SMTP, statements attached

- Type: decision, fix
- Where: `backend/src/notifications/mail.service.ts`, `backend/src/notifications/dispatcher.service.ts`, `backend/prisma/migrations/20261218100000_notification_attachment`, branch `feature/be-go-live`
- Change: real email delivery (D11, email part). Behaviour worth knowing:
  1. `EMAIL_DRIVER=smtp` sends through any SMTP server, so Resend, Amazon SES or any other provider is a settings change (examples in `.env.example`). `log` stays the default.
  2. **Fix:** monthly statement and settlement emails used to carry a signed download link, which expires after 15 minutes (`FILE_URL_TTL_SECONDS`), so a tenant opening the email later got an error. The PDF is now attached to the email instead (new nullable `Notification.attachmentFileId`). The templates already said "is attached", which is now true, so the extra link line under the body is gone. This replaces point 6 of the slice 7 entry and point 6 of the slice 8 entry. The in app copy is unchanged.
  3. The SMTP login is checked at startup. An unreachable server only logs a warning (the API still starts), and each message is retried 3 times before it is FAILED with the reason, as before.
  4. `docker compose up -d` also starts Mailpit: every email the app sends locally appears at http://localhost:8025, including password reset and invite links. The e2e suite sends a real email with an attached PDF through it, and CI runs the same test.
  5. Dependencies: nodemailer 10. `pnpm audit` overrides added for `semver` (used by BullMQ) and `effect` (Prisma tooling). Two build time advisories remain (Prisma's `deepmerge-ts`, ExcelJS's `glob`), both need a major upgrade upstream and neither runs in the API.
- Frontend action: none. No contract change, `Notification` responses are unchanged.

### 2026-12-18: SMS and WhatsApp drivers

- Type: decision
- Where: `backend/src/notifications/text-messages.ts`, `backend/src/notifications/dispatcher.service.ts`, branch `feature/be-go-live`
- Change: the SMS and WhatsApp part of D11. The client still has to choose and open the accounts, the code for each option is ready. Behaviour worth knowing:
  1. SMS: `SMS_DRIVER=notifylk` (Notify.lk, Sri Lankan gateway) or `twilio`. WhatsApp: `WHATSAPP_DRIVER=meta` (WhatsApp Cloud API). The default stays `log`, and the API refuses to start when a chosen driver is missing its credentials.
  2. **Client action (WhatsApp):** Meta only lets a business start a conversation with an approved message template. Every WhatsApp message goes out as one template (`rms_notification` by default) whose body has a single variable holding our rendered text. The client creates it once in WhatsApp Manager (Utility, English, body "Message from <property>: {{1}}", details in `.env.example`). New lines in our text become spaces, as Meta requires for variables.
  3. Numbers stored as `077 123 4567` are sent as Sri Lankan (+94), `+` numbers as they are.
  4. A message the provider accepts is SENT (handset delivery would need the provider's delivery webhook, not built). A wrong number, a refused login or any other 4xx answer fails the row at once with the provider's reason. Network errors, 5xx and 429 are retried up to 3 times, as for email.
  5. Tested against a local stand in for each provider: the exact requests (URL, auth, number format, body) and the error handling. The test run never reaches a real provider.
  6. Also fixed: a lint error in the SMTP e2e test from the previous commit.
- Frontend action: none. No contract change.

### 2026-12-23: frontend Playwright suite against the real API, multer fix

- Type: fix, test result
- Where: `backend/package.json`, branch `feature/be-go-live`
- Change:
  1. **Fix:** `src/files/upload.ts` imports `multer`, which was only installed as a dependency of `@nestjs/platform-express`. After the last dependency changes pnpm no longer exposed it, so the production build (`pnpm build && pnpm start:prod`) crashed at startup while tests and dev mode still worked. `multer` 2.5.0 (the version Nest uses) is now a direct dependency, and every import in `src` was checked to resolve.
  2. Handover 12.3 step 6 done: the frontend Playwright suite ran against this API (production builds of both, fresh seed, one worker, each project after a reseed). Mobile and desktop: 6 of 7 pass. The 7th, `settlement.spec.ts`, stops at `toHaveURL(/\/settlements\/lse_/)`, which expects the mock's id format. The real API uses UUIDs (D13). With only that pattern changed to a UUID the whole settlement flow passes on both projects (both signatures, approve, lease closed, unit vacant).
  3. **Frontend action (Dunith):** make that URL check id agnostic, for example `/\/settlements\/[^/]+$/`, so the suite passes in both modes.
  4. Running the suite on this laptop needs `--workers=1`: with 7 parallel browsers every page load timed out.
  5. On this machine `pnpm build` in frontend fails to download the Inter font from Google with Turbopack (its TLS certificate check). `NEXT_TURBOPACK_EXPERIMENTAL_USE_SYSTEM_TLS_CERTS=1 pnpm build` works. No code change.
  6. The demo seed gives tenants realistic addresses (for example `@gmail.com`). Locally all mail goes to Mailpit, but never run the demo seed with a real email or SMS provider configured.

### 2026-12-28: Vercel mode (API as a Vercel Function, Neon database)

- Type: feature
- Where: `backend/src/config/env.ts`, `backend/src/jobs/cron.controller.ts`, `backend/src/files/object-store.ts`, `backend/vercel.json`, `docs/deploy-vercel.md`, branch `feature/be-vercel`
- Change: the team chose free hosting on Vercel plus Neon for the demo and in-house use. The server setup is unchanged; Vercel mode switches on by itself when `VERCEL=1` (Vercel sets it).
  1. No Redis or BullMQ on Vercel. Vercel Cron calls `GET /api/v1/cron/nightly` (19:00 UTC, 00:30 to 01:29 Colombo) and `/cron/morning` (03:00 UTC, 08:30 to 09:29 Colombo) with `Authorization: Bearer <CRON_SECRET>`. The free plan allows each cron once a day inside its hour, so the dependent jobs run in their server order inside one request. Monthly jobs join the nightly batch on the 1st. `?date=YYYY-MM-DD` replays a day. The backup job is not run there (no `pg_dump`); Neon keeps its own history.
  2. Messages: services already kick the dispatcher after their commit. On Vercel the response is followed by `waitUntil(dispatcher.whenIdle())`, so receipts and invites are sent before the function freezes. Each cron batch also flushes, which covers the retries the server does every minute.
  3. New `STORAGE_DRIVER=database` keeps file bytes in a new table `StoredBlob` (migration `20261228100000_stored_blob`), because Vercel has no writable disk. The seed, backups and restore work with it too. The demo seed's 156 files are about 130 kB.
  4. New `REFRESH_COOKIE_SAMESITE` (`lax` default, `none` for an app on another site such as two `*.vercel.app` projects). Safari still blocks that cookie, see the limits in `docs/deploy-vercel.md`.
  5. `REDIS_URL=off` turns Redis off on a server too; health then reports `redis: "off"`.
  6. Tested: unit tests for the settings, a new e2e suite booting the app in Vercel mode (database files, signed downloads, health, cron auth, batch order, skips on rerun), and a rehearsal on a scratch database: migrate, seed into `StoredBlob`, run the built API with `VERCEL=1`, then login, dashboard, invoice PDF, agreement download, Excel export, both cron batches and a reset email through Mailpit.
- Frontend action (Dunith), only needed on Vercel:
  1. Photos over about 4.5 MB are refused by Vercel before they reach the API. Resizing images in the browser before upload fixes it.
  2. Done in the follow up below (same origin proxy in `frontend/next.config.ts`).

### 2026-12-28: same origin API proxy for Vercel (frontend config)

- Type: fix, frontend file touched with Dasun's approval
- Where: `frontend/next.config.ts` (new `rewrites()` only), `docs/deploy-vercel.md`, branch `feature/be-vercel`
- Change: with the app and the API on two `*.vercel.app` projects the refresh cookie was third party, which Safari and iPhones block, so sessions ended after the 15 minute access token. When `API_PROXY_URL` is set at build time, Next.js now rewrites `/api/v1/:path*` to that API origin, and `NEXT_PUBLIC_API_URL` is set to the app's own origin. The browser only talks to one origin, the cookie is first party with the default `SameSite=Lax`, and CORS is not involved. Signed file URLs still point straight at the API (`PUBLIC_API_URL`), which needs no cookie.
  1. Unset `API_PROXY_URL` (local dev, mock mode, the existing setup): `rewrites()` returns nothing, so behaviour is unchanged.
  2. Tested locally: API on 4000, `pnpm dev -p 3002` with the proxy. Every API call went to localhost:3002, the refresh cookie was set on the app's origin with path `/api/v1/auth`, and after replacing the access token with an expired one the app called `/auth/me` (401), `/auth/refresh` (200) and stayed on the dashboard. `tsc` and `eslint` pass on the frontend.
- Frontend action (Dunith): review the `rewrites()` block in `next.config.ts`. No change to the API layer, types or mocks.

### 2026-12-28: fixes from Dunith's QA report (QA-01, QA-02, QA-03, QA-07, QA-10)

- Type: fix, plus a small contract change, branch `feature/be-vercel`
- Where: `backend/src/notifications/dispatcher.service.ts`, `backend/src/billing/payments.service.ts`, `backend/src/rent-revision/rent-revisions.service.ts`, `backend/test/setup-env.ts`, `backend/.env.example`, `docs/local-setup.md`, `backend/src/leases/leases.service.ts`, `frontend/src/lib/api/types.ts`, `docs/api-contract.md`, the mocks
- Change:
  1. QA-01: receipt and rent revision emails now carry their PDF (`receipt-RCT-....pdf`, `rent-revision-<unit>.pdf`). The PDF is rendered when the email is sent, so nothing extra is stored.
  2. QA-02: `test/setup-env.ts` always sets `API_RATE_LIMIT_PER_MINUTE=100000`, so `pnpm test:e2e` passes with the default `.env`.
  3. QA-03: `FRONTEND_ORIGIN` in `.env.example` also lists `http://localhost:3100` (Playwright). An existing `.env` needs the port added by hand.
  4. QA-10: `docs/local-setup.md` labels the two MAINTENANCE users "Maintenance (technician)" and lists the role values.
  5. Fresh setup: `pnpm install` in `backend` runs `prisma generate` (postinstall), checked on a fresh clone. The setup guide also has a troubleshooting row for it.
  6. QA-07 (D23): `Lease.hasAgreement: boolean`, true once at least one agreement version is uploaded. Returned on every lease response (list, detail, create, renew, terminate). Mocks derive it in `refresh()`. A new lease starts with `false`.
- Frontend action (Dunith): optional, show a "missing agreement" badge where `hasAgreement` is false (leases list and lease detail). Test fixtures that build a `Lease` need `hasAgreement` (done in `revisions.test.ts`).

### 2026-12-28: backup and restore rehearsal (QA-06)

- Type: test, no code change
- Where: local Docker stack, `pnpm job:run backup --force` and `pnpm backup:restore`
- Result:
  1. Backup with a 32 byte random key, `BACKUP_PG_DUMP="docker exec rms-postgres-1 pg_dump"`: one encrypted file of 393 KB (database dump 456 KB plus 156 stored files) in about 6 s.
  2. `--verify` passed every checksum. A wrong key is refused with "wrong BACKUP_ENCRYPTION_KEY or a damaged file".
  3. Unpacked with `--out`, then `pg_restore --clean --if-exists --no-owner` into an empty database: exit 0. All 40 tables have the same row counts as the live database (6,594 rows), payment and rent totals and password hashes match, and the 156 files are byte for byte identical.
  4. The API started on the restored database: health ok, manager login, leases list and an agreement PDF download all worked.
- Before go-live: set a real `BACKUP_ENCRYPTION_KEY` and keep a copy of it outside the server (a backup cannot be opened without it), point `BACKUP_DIR` at a disk that is itself copied off site, and repeat this rehearsal once on the production server. On Vercel the backup job does not run, use Neon's point in time restore instead.

### 2026-12-28: email only, no SMS or WhatsApp for now

- Type: change (seed data only), branch `feature/be-vercel`
- Where: `backend/prisma/seed/catalog.ts`, `test/notifications.e2e-spec.ts`, `test/jobs.e2e-spec.ts`, `src/notifications/templates.spec.ts`, `.env.example`, `backend/README.md`, `docs/local-setup.md`
- Change: decided with Dasun, tenants are reached by email and in the app only.
  1. The seed has an email and an in app template for every event. New email templates: rent due reminder, rent due today, maintenance update. The SMS and WhatsApp templates moved to `TEXT_TEMPLATES`, which is not seeded.
  2. With no SMS or WhatsApp template, nothing is queued on those channels, and the seeded message history is email and in app only (194 emails, 32 in app).
  3. The SMS and WhatsApp code and drivers stay, unchanged and still tested (the notifications and text delivery suites add `TEXT_TEMPLATES` themselves). No contract change: `NotificationChannel` still lists SMS and WHATSAPP.
  4. Run `pnpm seed:reset` to get the new templates locally.
- Frontend (done by Dasun, with approval to edit the frontend):
  1. Tenant portal, "How we contact you": only the email switch. The WhatsApp number field stays, it is contact data.
  2. Template editor: the preview shows the email only, the SMS and WhatsApp tabs are gone.
  3. Delivery log: no channel filter (every row is an email). Tenant, Messages tab: the channel filter offers Email and In app.
  4. Mocks: templates match the backend seed, and reminders, due today notices and maintenance updates go by email.
  5. `SmsPreview`, `WhatsappPreview` and `lib/sms.ts` are kept but unused, for when text messages come back.
- Frontend action (Dunith): review the changes above. `tsc`, `eslint` and Vitest (250 tests) pass.

## 2026-12-29: API build fix for Vercel

- Type: fix (backend only), branch `fix/vercel-build`
- Where: `backend/src/notifications/text-messages.ts`
- Change: Vercel's NestJS build type checks the API on its own and saw a global `Response` type without `ok` and `status`, so the first deploy failed with TS2339 in `text-messages.ts`. The provider call now uses a small local `HttpReply` type for the fetch reply. No behaviour change, no contract change.
- Frontend action: none.

## 2026-12-29: QA-13 and QA-14 from Dunith's phone testing

- Type: fix (backend), branch `fix/qa-13-14`
- Where: `backend/src/config/env.ts`, `backend/src/files/files.service.ts`, `backend/.env.example`, `docs/deploy-vercel.md`, `docs/api-contract.md` (Files paragraph)
- QA-13: with `NODE_ENV=production` the API no longer starts without `PUBLIC_API_URL`, and the value must start with `http://` or `https://`. Development keeps the `http://localhost:4000` default. On Vercel an unset value uses the address Vercel gives the deployment (the production domain in production, the preview address in a preview), so a first deploy needs nothing filled in afterwards.
- QA-14: a HEIC upload is refused with 422. Message and `errors.file`: "HEIC photos cannot be shown in most browsers. Upload a JPEG or PNG instead (on an iPhone: Settings, Camera, Formats, Most Compatible)." AVIF stays accepted (Chrome, Edge, Firefox and Safari show it). No contract type change.
- Frontend action (Dunith): none required, the 422 message shows as is. Optional: leave `.heic` out of the `accept` list of the upload buttons. The QA_REPORT rows for QA-13 and QA-14 are on `chore/phone-testing`; set them to Fixed when that branch is merged.

## 2026-12-29: no demo password or client documents in the public repository

- Type: change (seed, tests, docs), branch `chore/hide-demo-data`
- Why: the repository is public, and the demo password written in it opened every database seeded with it, the live Vercel demo included.
- Seed: the demo logins get the password from `SEED_PASSWORD` in `backend/.env` (8 or more characters, shared privately, never committed). `pnpm seed` stops with a clear message before it wipes anything when it is missing. `DEMO_PASSWORD` is gone from `prisma/seed/catalog.ts`.
- Tests: the backend e2e suites use a test only password on their own test database. The Playwright helper types `E2E_PASSWORD` (the seed password) against the real backend, and a dummy password in mock mode.
- Docs: README files, local setup, deploy guide, handover and QA report say "the seed password" instead of the value.
- No longer tracked (kept on disk, now in `.gitignore`): `docs/RMS_Requirements.pdf`, `docs/RMS_Technical_Proposal.docx`, `docs/reference/`. They stay in the git history.
- Frontend action (Dunith): before pulling, copy those three out of the repo folder (a pull removes files that stop being tracked), then put them back. Add `SEED_PASSWORD` to `backend/.env` before the next `pnpm seed:reset`. No contract change.
