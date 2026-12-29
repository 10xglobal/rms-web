# RMS full integration QA report

First run: 24 Dec 2026. Retest: 28 Dec 2026 (section 7). Scope: backend (NestJS, Dasun) integrated with the frontend (Next.js, Dunith), run against the real API with `NEXT_PUBLIC_USE_MOCKS=false`.

## 1. Environment

| Item | Value |
| ---- | ----- |
| Setup | docs/local-setup.md, Docker (Postgres 5433, Redis, S3 test server, Mailpit), `pnpm db:deploy`, `pnpm seed:reset`, API on :4000 |
| Email | `EMAIL_DRIVER=smtp` into Mailpit, read through its API on :8025 |
| Storage | `STORAGE_DRIVER=s3` against the S3 test server on :9090 (bucket `rms`) |
| Frontend | production build, served on :3100 (the port the Playwright config expects) |
| Browser | fresh Playwright contexts. The only service worker is the PWA `sw.js`, and no mock handler answers any request (API calls reached :4000) |
| Business clock | the API uses the real date (24 Dec 2026). Jobs were replayed with `pnpm job:run <name> --date=...` |
| Local changes | `backend/.env` only (gitignored): S3 storage, and `http://localhost:3100` added to `FRONTEND_ORIGIN` (see QA-03) |

Docker Desktop hung once during the run and was restarted. The role matrix and backend e2e were rerun after that, and only the reruns are counted.

## 2. Summary

| Result | Count |
| ------ | ----- |
| Checks passed | 74 |
| Checks failed | 6 |
| Not run | 1 (nightly backup job, needs `BACKUP_ENCRYPTION_KEY`) |

There are no Critical or High findings. Money rules, security, files and idempotency all behave as written in the handover. The first run logged ten issues (2 Medium, 8 Low), the retest added QA-11 (Low). After the retests 10 are Fixed, 1 Accepted (QA-05) and 1 Open (deferred, QA-04), see the Status column and sections 7 to 9. Phone testing on 29 Dec 2026 added QA-13 (Medium, must be fixed before go-live) and QA-14 (Low), both Open, see section 11. Two are test or tooling issues (QA-02, QA-09), one is a frontend test fix already applied (QA-08).

| Area | Pass | Fail | Notes |
| ---- | ---- | ---- | ----- |
| 1. Contract | 4 | 1 | 125 of 125 endpoints present with the same method and path. Swagger has no response schemas (QA-04) |
| 2. Seed and logins | 4 | 0 | 8 of 8 logins, role value is `MAINTENANCE`, lockout works |
| 3. Test suites | 7 | 2 | backend e2e fails with the default `.env` (QA-02), Playwright settlement spec fails as shipped (QA-08, fixed) |
| 4. Business rules | 19 | 0 | all with real numbers, see section 4 |
| 5. Security | 8 | 0 | role matrix, scoping, tokens, 410s, CORS |
| 6. Files | 6 | 0 | uploads persist in S3, PDFs show the logo, real .xlsx |
| 7. Emails | 4 | 2 | receipt and rent revision emails have no PDF attached (QA-01) |
| 8. Scheduled jobs | 8 | 0 | 8 jobs run, each twice. Backup not run |
| 9. Persistence | 2 | 0 | page reload and API restart |
| 10. Handover section 10 | 12 | 1 | D23 `hasAgreement` flag not implemented (QA-07) |

## 3. Bugs

Severity scale: Critical (data loss, money wrong, security hole), High (feature broken), Medium (wrong behaviour with a workaround), Low (cosmetic, docs, tooling).

| ID | Severity | Area | Steps | Expected | Actual | Owner | Status |
| -- | -------- | ---- | ----- | -------- | ------ | ----- | ------ |
| QA-01 | Medium | Emails | Record a payment (`POST /payments`), or run `rent-revision`, then open the mail in Mailpit | Handover 4.4 step 8 and 4.2: receipt email and rent revision email carry the PDF | `Receipt RCT-...` and `Rent revision for unit ...` arrive with 0 attachments, yet the receipt body says "Receipt ... is attached". Only the statement and settlement emails attach a PDF (`emailAttachmentFileId` is set only in `reports.service.ts` and `settlements.service.ts`) | Backend | Fixed |
| QA-02 | Medium | Tests | Follow docs/local-setup.md, then `pnpm test:e2e` in `backend` | All suites pass | `endpoints.e2e-spec.ts` fails 36 tests with 429. `.env` copied from `.env.example` sets `API_RATE_LIMIT_PER_MINUTE=600`, and `test/setup-env.ts` uses `??=`, so the test default of 100000 never applies. Passes (143 of 143) with `API_RATE_LIMIT_PER_MINUTE=100000` | Backend | Fixed |
| QA-03 | Low | Docs and config | Follow handover 12.3 (frontend on port 3100) against the default `.env` | Browser calls to the API work | CORS blocks :3100, because `FRONTEND_ORIGIN` defaults to ports 3000 and 3001. Preflight from `http://localhost:3100` gets no `Access-Control-Allow-Origin` until it is added | Backend | Fixed |
| QA-04 | Low | Contract and Swagger | Open `/api/docs-json` | Routes list request and response schemas and the allowed roles, so Swagger can be compared with `types.ts` | Every route has only `200: { description: "" }`, no response schemas, no role or security info. Shapes could only be checked by calling the API | Backend | Open (deferred) |
| QA-05 | Low | Auth | Log in, `POST /auth/logout`, then `GET /auth/me` with the old access token | Logout ends the session | Refresh is revoked (401) and the cookie is cleared, but the access token keeps working until it expires (15 min). Expected for stateless JWTs, listed so it is a conscious choice | Backend | Accepted |
| QA-06 | Low | Jobs | `pnpm job:run backup` with the default `.env` | A backup is written | Skipped with "BACKUP_ENCRYPTION_KEY is not set". Fine locally, must be set in production. Not exercised | Backend | Fixed |
| QA-07 | Low | Contract | `GET /leases/{id}` | D23 recommended default: `Lease.hasAgreement` boolean so the UI can flag a lease with no agreement | Field absent, and `types.ts` has no such field. D23 is a recommendation, not a decided row | Backend | Fixed |
| QA-08 | Low | Playwright | Reseed, `pnpm test:e2e --project=mobile` against the real backend | `settlement.spec.ts` passes | Failed: it waits for the URL `/settlements/lse_...` (a mock id prefix), real ids are UUIDs. **Fixed in frontend** (regex now `/\/settlements\/[\w-]+$/`). Both projects pass after the fix | Frontend | Fixed |
| QA-09 | Low | Playwright | `pnpm test:e2e --project=mobile` with default workers against the real backend | All pass | `layout-a11y` "core screens" timed out at 60 s in one of two runs. It passes alone (22 to 34 s) and with `--workers=1`. Handover 12.3 should say to use `--workers=1` for real backend runs (login limit is 20 per minute per IP too) | Frontend | Fixed |
| QA-10 | Low | Docs | Read docs/local-setup.md section 5 | Role names match the contract | Table says "Technician" for the two MAINTENANCE users. The API role value is correctly `MAINTENANCE`, only the label differs | Backend (docs) | Fixed |
| QA-11 | Low | Frontend access | Log in as accountant@rms.lk, open `/leases` | Handover 2.5 matrix: Accountant has read access to tenants and leases, and `GET /leases` allows AC | "You do not have access to this page". Leases is not in the accountant's navigation either (`navigation.ts` lists ADMIN and TENANT only). Found during the retest, not fixed here | Frontend | Fixed |
| QA-12 | Low | Frontend access | Compare `navigation.ts` and the role checks with the role matrix (handover 2.5) for all 5 roles | Accountant: read access to units, tenants, maintenance, inventory and inspections, billing settings and the property profile (contract: `GET` allows AC on all of them) | The accountant menu has none of these pages, and the route guard blocks them. Super Admin, Manager, Maintenance and Tenant match the matrix, apart from the smaller items in section 9 | Frontend | Fixed |
| QA-13 | Medium | Config and files | Set up the API with `NODE_ENV=production` and every required setting, but leave `PUBLIC_API_URL` out of `backend/.env` and the shell. Start it, upload a photo to a maintenance job, then read `photos[].url` from `GET /maintenance-jobs/{id}` on another device | The API refuses to start in production without `PUBLIC_API_URL` | No startup error: the value falls back to `http://localhost:4000` (`backend/src/config/env.ts:295`), so every photo and file link points at the viewer's own device and does not load | Backend | Open (fix before go-live) |
| QA-14 | Low | Files | Log in as maintenance@rms.lk, open a job, choose the upload button (not Take photo) and pick a `.heic` file, then view the job in Chrome | The photo is converted to JPEG on upload, or rejected with a clear message | The file is accepted and stored as `image/heic` (`backend/src/files/sniff.ts:25`), and Chrome cannot display it, so it shows as a broken image | Backend | Open |

Status key: Fixed (verified in the retest), Accepted (known and kept as is), Open (still to do). QA-05 is accepted because the access token is deliberately short lived (15 minutes), which is the usual trade off of stateless tokens. QA-08 is fixed on branch `qa/retest` (the test fix from `qa/full-integration` is not on develop yet).

### Frontend fixes made

| Fix | File |
| --- | ---- |
| QA-08: accept real UUID ids in the settlement hub URL assertion | `frontend/e2e/settlement.spec.ts` |
| QA-07: "Missing agreement" badge and upload shortcut (retest, section 7) | `frontend/src/features/leases/` |

No other frontend bug was found. Frontend typecheck, lint, build and Vitest are clean.

## 4. Evidence by area

### 1. Contract

- `docs/api-contract.md` lists 125 endpoints. The Swagger JSON has 126 paths, the extra one is `GET /health`. No missing route, no method or path difference.
- Role matrix: 117 role-restricted endpoints x 5 roles (585 calls, fake ids). Allowed roles never got 401 or 403, other roles always got 403, no 5xx. No token gives 401 everywhere. The only noise were 429s from my own login bursts.
- Response shapes: 49 GET endpoints checked field by field against `types.ts` with the TypeScript checker (first 3 items of each list): required fields, null rules, literal unions, integer `...Cents` and `...Bps`, `+05:30` timestamps, pagination keys. 49 of 49 conform, no extra fields.
- `pnpm contract:check` reports the backend copy of `types.ts` in sync.

### 2. Seed and logins

- All 8 demo users log in with `demo1234`. Roles: SUPER_ADMIN, 2 MANAGER, ACCOUNTANT, 2 MAINTENANCE, 2 TENANT. Refresh cookie is `HttpOnly; SameSite=Lax; Path=/api/v1/auth`.
- Lockout: 4 wrong passwords give 401 `INVALID_CREDENTIALS`, the 5th locks the account (`lockedUntil` +15 min). Further attempts, even with the right password, give 429 `TOO_MANY_ATTEMPTS`. Login works again after the lock expires. Login is also limited to 20 per minute per IP.
- Seed matches handover section 9 in structure: 40 units, 32 tenants, 31 leases (26 active, 3 move out, 2 closed at seed), 5 role rows, 13 templates plus 11 IN_APP templates (D9), settings 25 / 100 bps / 5 days / 30% / 1000 bps, A-304 settlement DRAFT signed by the manager only. Row counts differ slightly from the 4 Dec numbers (more penalties and notifications, A-304 balance due is Rs. 132,060.00, not Rs. 158,100.00) because the seed was built for 24 Dec, as section 9 says counts drift.

### 3. Tests

| Suite | Result |
| ----- | ------ |
| Backend `pnpm typecheck`, `pnpm lint` (with em dash check) | pass |
| Backend `pnpm test` | 140 of 140 |
| Backend `pnpm test:e2e` | 248 pass, 36 fail with the default `.env` (QA-02). The failing suite passes 143 of 143 with the rate limit override |
| Frontend `pnpm typecheck`, `pnpm lint`, production build | pass |
| Frontend Vitest | 249 of 249 |
| Playwright against the real backend, mobile | 7 of 7 (reseeded, `--workers=1`) |
| Playwright against the real backend, desktop | 7 of 7 (reseeded, `--workers=1`) |

### 4. Business rules (real numbers)

Test leases: rent Rs. 100,000.00, due day 5, invoice `2026-12` due 05 Dec.

| Rule | Input | Result |
| ---- | ----- | ------ |
| Grace 5 days | job for 10 Dec | 0 penalties |
| 1% per day, simple | job for 11 Dec, 12 Dec | Rs. 1,000.00 each, base Rs. 100,000.00 |
| Partial payment lowers base | pay Rs. 42,000.00 on 12 Dec | Rs. 2,000.00 to penalties, Rs. 40,000.00 to rent. 13 Dec penalty Rs. 600.00 on base Rs. 60,000.00 (matches the handover example) |
| Cap | cap set to 3% (Rs. 3,000.00) | 14 Dec penalty trimmed to Rs. 400.00, nothing on 15 Dec. Setting restored |
| Penalties first | pay Rs. 30,000.00 | Rs. 600.00 + Rs. 400.00 penalties, then Rs. 29,000.00 rent |
| Oldest first | Oct, Nov, Dec invoices of Rs. 100,000.00, pay Rs. 150,000.00 | Oct paid in full, Nov Rs. 50,000.00, Dec untouched |
| Overpayment credit | pay Rs. 150,000.00 on one Rs. 100,000.00 invoice | unallocated Rs. 50,000.00, balance `-5000000`, `creditCents` 5000000. Generating `2027-02` gives the new invoice `creditAppliedCents` 5000000, status PARTLY_PAID, a `CREDIT_APPLIED` ledger row, payment unallocated 0 |
| Reversal, mistake | pay on 8 Dec, reverse MISTAKE | invoice back to OVERDUE, paid 0, no penalties, payment and receipt REVERSED, `REVERSAL` debit |
| Reversal, cheque bounced | same, reason CHEQUE_BOUNCED | 13 backfilled penalties (11 to 23 Dec) of Rs. 1,000.00 each, ledger `PENALTY` rows dated those days, balance Rs. 113,000.00. A second reverse gives 409 |
| Rent revision, D1 | anniversary 3 Dec, 5 Dec (on due date), 6 Dec (day after), per lease 800 bps | Dec invoice Rs. 110,000.00, Rs. 110,000.00, Rs. 100,000.00 (old rent), Rs. 108,000.00. Nov invoices unchanged at Rs. 100,000.00 |
| Rent revision job | `rent-revision` for 24 Dec, twice | 4 revisions with `effectiveDate` equal to the anniversary, rent `old + 10%`, notice PDF and `noticeSentAt` set. Rerun creates 0. Issued invoices not changed |
| Settlement refund | deposit Rs. 300,000.00, rent due Rs. 200,000.00, damages Rs. 10,000.00 | refund Rs. 90,000.00 (`9000000`) |
| Settlement balance due | deposit Rs. 150,000.00, rent due Rs. 200,000.00 | refund `-5000000` (balance due) |
| 409 while inspection open | `POST /settlements/{leaseId}` before the move-out inspection is completed | 409 "Complete the move-out inspection before calculating the settlement" |
| Terminate and complete | terminate, then tenant signs, approve, complete (A-304) | unit MOVING_OUT after terminate. After complete: lease CLOSED, unit VACANT. Approve without both signatures 409, complete before approve 409, complete twice 409, staff cannot sign as TENANT (422) |
| Critical notices | tenant@rms.lk email off, SMS on, WhatsApp off | automated `OVERDUE_NOTICE` email still delivered (in Mailpit), SMS delivered. `PAYMENT_REMINDER` created SMS only, no WhatsApp row. Manual send: `PAYMENT_REMINDER` EMAIL and WHATSAPP give 422 `errors.channel`, `LEASE_EXPIRY_30` EMAIL 422, `OVERDUE_NOTICE`, `RENT_REVISION_NOTICE`, `SETTLEMENT_STATEMENT` EMAIL accepted |

Also confirmed: waiver needs SA and a reason of 5 or more characters (422 and 403 otherwise, 409 when repeated), void of a maintenance invoice clears `invoiceId` so it can be invoiced again (D18), completing a chargeable job auto creates the invoice per the contract.

### 5. Security

- Role matrix: see section 1.
- Tenant scoping: another tenant's invoice 403, invoice PDF 403, receipt PDF 403, maintenance request 403, photo upload on their request 403, agreement download 403. A technician sees 7 of 29 jobs and gets 403 on an unassigned one. A tenant cannot assign a job or change `chargeableToTenant`.
- Tokens: refresh rotates the cookie, reusing an old refresh token gives 401 and revokes the family, logout clears the cookie and later refresh gives 401, a tampered access token gives 401.
- Links: invite and reset tokens are single use and expire. Reused, expired and garbage tokens all give 410 `TOKEN_INVALID`. A short password gives 422.
- CORS: `http://localhost:3000` and `3001` get `Access-Control-Allow-Origin` with credentials. `evil.example.com` and `null` get nothing. `Content-Disposition` is exposed.

### 6. Files

- S3 test server object count grew with each upload (182 to 186 in one run), files still served after an API restart.
- Logo, agreement (new version 3, name sanitised from `../../agreement.pdf`), expense receipt, maintenance photo, inventory photo and inspection line photo all upload. A photo on a SIGNED inspection gives 409.
- Validation: PDF as logo 422, missing file 422, 11 MB file 422, a fake `.png` that is really an executable 422, PDF as a maintenance photo 422.
- Signed URLs: valid URL gives 200 with the right bytes and content type. A changed signature and an unsigned URL both give 403.
- PDFs (invoice, receipt, inspection, rent notice, arrears) start with `%PDF-`. The invoice PDF shows the uploaded logo (one embedded image, letterhead text extracted).
- Excel: tenant statement, income and expense, profit and loss, arrears and occupancy return the xlsx content type, valid zip files with `xl/workbook.xml` and a worksheet.

### 7. Emails in Mailpit

| Email | Result |
| ----- | ------ |
| Receipt | delivered, no PDF (QA-01) |
| Invite | delivered, link `/set-password?token=...`, 7 days |
| Password reset | delivered, link `/reset-password?token=...`, 1 hour. Unknown email still gives 204 |
| Monthly statement | delivered with the PDF attached |
| Settlement statement | delivered with the PDF attached |
| Overdue notice | delivered, also when the tenant switched email off |
| Rent revision notice | delivered, no PDF (QA-01) |

### 8. Scheduled jobs

Each job run, then run again without `--force` (skipped as already done) and again with `--force` (no new rows).

| Job | First run | Rerun |
| --- | --------- | ----- |
| sync-statuses | 0 changes | 0 |
| generate-invoices (25 Dec) | 38 invoices, 38 ledger rows | 0 created, 38 skipped |
| accrue-penalties (24 Dec) | 19 penalties | 0 |
| rent-revision (24 Dec) | 4 revisions | 0 |
| lease-expiry-alerts | 1 notification | 0 |
| payment-reminders | reminder on due minus 3, overdue notice the day after | 0 |
| monthly-statements (1 Jan) | 41 statements, 42 notifications | 0 |
| recurring-expenses (1 Jan) | 5 expenses | 0 |

A job date that already has a run is skipped unless `--force`, so an invoice created after that run is not picked up for the same date until `--force`. That matches the idempotency design.

### 9. Persistence

Logging in as the accountant, reloading the page keeps the session and the dashboard. Row counts (299 payments, 384 invoices, 208 files) and file downloads were identical before and after an API restart.

### 10. Handover section 10 decisions

| Decision | Result |
| -------- | ------ |
| D1 first invoice on or after anniversary | pass |
| D2 grace 5, 1% simple, 30% cap | pass |
| D3 auto apply credit | pass |
| D4 no proration, no first invoice on lease creation (0 invoices after create) | pass |
| D5 403 for another tenant's record | pass |
| D7 invite email with set-password link | pass |
| D10 manual sends respect preferences, critical events always emailed | pass |
| D15 reversal, bounced cheque backfills | pass |
| D17 5 failures lock for 15 minutes, 429 `TOO_MANY_ATTEMPTS` | pass |
| D18 void clears maintenance `invoiceId` | pass |
| D22 no penalty backfill from the job, only on bounced cheque | pass |
| D24 terminate gives MOVING_OUT, complete gives VACANT | pass |
| D25 approve and complete are safe to retry (second complete 409) | pass |
| D9 in app alerts: new tenant request reaches managers, job assignment reaches the technician | pass |
| D23 `hasAgreement` on Lease | not implemented (QA-07) |

## 5. Not covered

Offline page and install prompt, pull to refresh, camera capture on a real phone, and a visual check at 375, 768 and 1280 px beyond the automated no sideways scroll and WCAG checks. The nightly backup. Real SMS, WhatsApp and S3 or R2 providers.

## 6. Test data

All QA records (about 15 test leases, tenants and units, one invited user) were created in the local database only, then wiped by `pnpm seed:reset` before the last Playwright runs. The local database was reseeded again at the end.

## 7. Retest after the backend fixes (28 Dec 2026)

Environment: `develop` at `8e92b7e` plus this branch. Docker was started again (the rms containers were stopped), then `pnpm install`, `pnpm db:deploy` and `pnpm seed:reset` in `backend`. `backend/.env` matches `.env.example` except for SMTP into Mailpit and the S3 test server. Result: 17 passed, 0 failed. Three issues remain Open (QA-04, QA-09 and the new QA-11), none above Low.

| Check | Result |
| ----- | ------ |
| Prisma client with no manual step | Pass. I deleted the generated client folder, ran `pnpm install`, and `postinstall` ran `prisma generate` and recreated it |
| `db:deploy` and `seed:reset` on a clean database | Pass. New migration `stored_blob` applied, seed completed, API started on :4000 |
| QA-01 receipt and rent revision PDFs | Pass. Mailpit shows `receipt-RCT-2026-000276.pdf` (1,783 bytes) and `rent-revision-Q-46846.pdf` (2,150 bytes), both application/pdf. Both open (pdfplumber reads 1 page each, letterhead, tenant and amounts) |
| QA-02 `pnpm test:e2e` with `API_RATE_LIMIT_PER_MINUTE=600` from `.env.example` | Pass, 16 suites and 290 of 290 tests. A first run failed 27 tests in 3 suites with `beforeAll` hooks over the 5 second limit, while I was booting the API and running the backup at the same time. The rerun on a quiet machine was clean, so this is load flakiness only |
| QA-03 CORS for :3100 | Pass. `.env.example` lists 3000, 3001 and 3100, a preflight from :3100 is allowed, `evil.example.com` is not. The setup guide mentions 3100 |
| QA-07 `Lease.hasAgreement` | Pass. Present as a boolean on the list and the detail, also for a tenant. A new lease reads false, true after `POST /leases/{id}/agreements` |
| QA-10 setup guide | Pass. Rows say "Maintenance (technician)", the guide lists the API role values and a Prisma generate note |
| QA-06 backup job | Pass. With a 32 character key and `BACKUP_PG_DUMP="docker exec rms-postgres-1 pg_dump"` the job wrote `rms-backup-2026-12-28.tar.gz.enc` (379,395 bytes: database 443,963 bytes, 157 stored files). `pnpm backup:restore <file> --verify` printed OK with the same counts. A wrong key and a damaged copy both fail with "could not be decrypted". No restore was run, the local database was not touched. The archive stays in the gitignored `backend/backups/` |
| Backend regression | Pass. Unit tests 144 of 144, typecheck and lint clean |
| Frontend regression | Pass. Lint, typecheck, Vitest 252 of 252 (3 new for the agreement flag helper), production build |
| Playwright against the real backend, `--workers=1`, reseeded before each project | Pass. Mobile 7 of 7, desktop 7 of 7 |
| Missing agreement badge, section 8 | Pass at 375, 768 and 1280 px, no sideways scroll |

QA-04 is deferred (see section 9): Swagger lists 126 operations with only the bearer scheme, no response schemas and no roles. QA-09 is still open: the handover and setup guide do not tell people to run Playwright with `--workers=1` against a real backend.

## 8. Missing agreement flag (frontend)

What it does: `Lease.hasAgreement === false` shows an amber "Missing agreement" badge.

| Screen | Behaviour |
| ------ | --------- |
| Lease list (cards below `md:`, table above) | New "Agreement" column. Leases with a file show "On file". Leases without show the badge and, for Super Admin and Manager (the roles allowed to upload), an "Upload" button that opens the upload dialog in place. The row does not open when the button or dialog is used |
| Lease detail | Badge next to the status, plus an amber "Missing agreement" banner above the expiry card with an "Upload agreement" button for Super Admin and Manager. Other roles see "Ask a manager to upload it." The Agreement documents panel shares the same dialog |
| After upload | The lists refresh, so the badge and banner disappear |

Checks as manager with the real backend: at 375 px the Upload button is 91 by 44 px (44 px target), at 768 px 91 by 44, at 1280 px 91 by 32 (mouse). The page does not scroll sideways at 375, 768 or 1280. Uploading from the list and from the detail banner both worked and cleared the badge. Accountants cannot open the Leases screen at all (QA-11), so the no upload path is covered by a unit test for the role rule.

Files: `features/leases/components/missing-agreement-flag.tsx`, `lib/agreement.ts` with tests, and small changes to `leases-table.tsx`, `lease-detail.tsx` and `agreements-panel.tsx` (the upload dialog is exported and can be controlled by a parent).

## 9. Second retest: accountant access and Playwright notes (28 Dec 2026)

| Item | Status | Detail |
| ---- | ------ | ------ |
| QA-11 accountant access to leases | Fixed | `Leases` added to the accountant menu (More sheet on phones, sidebar on desktop) and the route guard. View only: no New lease, Renew, Terminate or agreement upload. "Record payment" stays. Tenant and unit names are plain text for roles that cannot open those pages (the tenant portal had a dead unit link too) |
| QA-09 `--workers=1` | Fixed | Documented in `frontend/README.md` ("Playwright against the real backend") and `docs/local-setup.md` section 9 |
| QA-04 Swagger schemas | Open (deferred) | Backend, decision to postpone |

Checked as accountant against the real backend (a test lease without an agreement): at 375 and 1280 px the list shows the "Missing agreement" badge with no Upload button and no New lease control, the detail shows the banner reading "No signed agreement is on file for this lease. Ask a manager to upload it.", one Record payment button, no Renew, Terminate or Upload, no tenant or unit links, no sideways scroll, and no 4xx response from the API. Lint, typecheck, Vitest (253) and Playwright (mobile 7 of 7, desktop 7 of 7, `--workers=1`, reseeded between projects) pass.

### Role matrix against the frontend configuration (not changed, for decision)

Compared `NAV_ITEMS`, `MOBILE_TABS` and the per screen role checks with handover 2.5 and the Roles column of the contract. Mismatches (QA-12, all fixed, see section 10):

| Area | Matrix and API | Frontend today |
| ---- | -------------- | -------------- |
| Units and property | AC read (`GET /units`, `GET /properties` allow AC) | Units page and Property Profile not available to Accountant |
| Tenants | AC read (`GET /tenants`) | Tenants page not available to Accountant |
| Maintenance jobs | AC read (`GET /maintenance-jobs`) | Not in the accountant menu, although the job detail screen already allows AC |
| Inventory and inspections | AC read | Not available to Accountant |
| Billing settings | AC read (`GET /settings/billing`) | Rates and Rules limited to Super Admin and Manager |
| Tenant: own unit and rent revisions | TN own unit, own revisions (`GET /units`, `GET /rent-revisions` allow TN) | Reached only through the lease detail, no separate pages. Fine, listed for completeness |

No mismatch found for Super Admin, Manager, Maintenance or Tenant in write actions: invoices, payments and reversals (SA, AC), waivers (SA), settlements (approve SA and MG, complete SA, MG and AC), expenses (SA and AC write), inventory, inspections and maintenance writes, billing settings (SA write), reminder schedule (SA and MG), users and roles (SA).

## 10. Third retest: accountant access (QA-12, 28 Dec 2026)

| Item | Status | Detail |
| ---- | ------ | ------ |
| QA-12 accountant access | Fixed | Accountant can open Units, Tenants, Maintenance, Inventory and Inspections, Property Profile and Rates and Rules (More sheet on phones, sidebar on desktop, route guard). Bottom tabs are unchanged (Home, Invoices, Payments, Expenses, More) |

- View only: no create, edit, delete, assign, upload, sign or approve control is shown to the accountant. Kept: Record payment, Generate invoice on a maintenance job. Rates and Rules and Property Profile render as read only details with no Save button. Tenant and unit names link again.
- Tests: `role-matrix.test.ts` reads the Roles column of `docs/api-contract.md` and checks all 5 roles against the navigation config. A page may never open for a role its GET endpoint refuses, and a role the API allows must get the page unless listed as a documented gap. A future mismatch fails the test.
- Real backend check as accountant at 375 and 1280 px: units (all tabs), tenants (all tabs), new and edit tenant (blocked), maintenance list and job, inventory and inspections, an inspection (checklist and comparison), rates, property and notifications. No sideways scroll and no 4xx response. `GET /maintenance-staff` is not called for the accountant.
- Maintenance invoice from start to finish: a chargeable job was completed with no costs, a labour line was added, then the accountant opened the job on a phone, tapped Generate invoice (`POST /maintenance-jobs/{id}/invoice` returned 201) and the page showed INV-2026-000296 with a View invoice link.

## 11. Phone testing findings (29 Dec 2026)

Found while looking into broken photos on an iPhone over the phone testing tunnel (docs/local-setup.md section 10). The broken photos themselves were a setup mistake, `PUBLIC_API_URL` held an example address, and needed no code change. It showed two related risks, logged above.

| ID | How it was checked | Not checked |
| -- | ------------------ | ----------- |
| QA-13 | `validateEnv` from the built API, called with `NODE_ENV=production` and no `PUBLIC_API_URL`, returns `http://localhost:4000` without an error | A full production start |
| QA-14 | The built type detection reads a HEIC file header as `image/heic`, and the maintenance, inventory, expense and lease upload rules accept any image | A real `.heic` file viewed in Chrome. The iPhone photos in this test arrived as JPEG |

Note for the QA-13 fix: docs/deploy-vercel.md fills in `PUBLIC_API_URL` after the first deploy. Once the API requires it, that step has to set the address before the first deploy.
