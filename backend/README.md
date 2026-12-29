# RMS backend

NestJS REST API for the Rental Management System. Owner: Dasun.

The full specification is [docs/BACKEND_HANDOVER.md](../docs/BACKEND_HANDOVER.md). The API contract is
`frontend/src/lib/api/types.ts`, copied byte for byte into `src/contract/types.ts` (see "Contract" below).

## Stack

NestJS 11, TypeScript 5.9 (strict), PostgreSQL 16 with Prisma 6, Redis and BullMQ, Jest and Supertest.

## Setup

Requirements: Node 20 or later, pnpm 10, Docker.

```bash
cd backend
pnpm install
cp .env.example .env              # defaults work for local development
docker compose up -d              # Postgres 5433, Redis 6379, S3 test server 9090, Mailpit 1025/8025
pnpm db:deploy                    # apply the migrations
pnpm seed:reset                   # wipe and seed demo data
pnpm start:dev                    # http://localhost:4000/api/v1
```

- API base: `http://localhost:4000/api/v1`
- Health: `GET /api/v1/health`
- OpenAPI docs: `http://localhost:4000/api/docs` (JSON at `/api/docs-json`)

Postgres is published on **5433**, not 5432, so it never clashes with a PostgreSQL installed on the machine.
Files use the local disk driver in development (`STORAGE_DRIVER=local`, stored under `./storage`).

### Demo logins

Every password is the `SEED_PASSWORD` from `.env` (shared privately, never committed): `admin@rms.lk`, `manager@rms.lk`, `accountant@rms.lk`, `maintenance@rms.lk`,
`chaminda@rms.lk`, `harini@rms.lk`, `tenant@rms.lk`, `tenant2@rms.lk`. The seed refuses to run when
`NODE_ENV=production`.

## Scripts

| Script | What it does |
| ------ | ------------ |
| `pnpm start:dev` | Run with watch mode |
| `pnpm build` and `pnpm start:prod` | Compile to `dist` and run it |
| `pnpm lint` | ESLint plus the em dash check (`scripts/check-no-em-dash.mjs`) |
| `pnpm typecheck` | `tsc --noEmit` over src, test and prisma |
| `pnpm test` | Unit tests (`src/**/*.spec.ts`) |
| `pnpm test:e2e` | HTTP tests against the real app and the `rms_test` database (`DATABASE_URL_TEST`) |
| `pnpm db:migrate` | Create and apply a migration in development |
| `pnpm db:deploy` | Apply pending migrations (CI, staging, production) |
| `pnpm seed` / `pnpm seed:reset` | Seed an empty database / wipe every table and reseed |
| `pnpm contract:sync` / `pnpm contract:check` | Copy the frontend contract / fail if the copy drifted |
| `pnpm job:run <name\|all> [--date=YYYY-MM-DD] [--force]` | Run a scheduled job for one business date (replay a missed night). A date that already succeeded is skipped unless `--force` |
| `pnpm backup:restore <file> [--verify] [--out=dir]` | Decrypt and check a backup archive, or unpack it (database dump plus stored files) for a restore |

## Scheduled jobs

With `JOBS_ENABLED=true` (the default outside tests) the API registers BullMQ job schedulers on Redis, cron in Asia/Colombo: `sync-statuses` 00:05, `generate-invoices` 00:30 (acts from the billing day to month end, so a missed night heals), `accrue-penalties` 01:00, `rent-revision` 01:30, `recurring-expenses` 02:00 and `monthly-statements` 06:00 on the 1st of the month, `lease-expiry-alerts` 08:00, `payment-reminders` 09:00, `backup` 03:00, plus message delivery every minute. Every run is logged in `JobRun`. A job that fails 5 times emails the super admins. Several API instances share one schedule, each run happens once.

## Files, messages, backups, limits and API docs

- **Backups.** The `backup` job writes `BACKUP_DIR/rms-backup-YYYY-MM-DD.tar.gz.enc` every night: a `pg_dump` custom format dump, every stored file and a `manifest.json` with checksums, gzipped and encrypted with AES-256-GCM (key from `BACKUP_ENCRYPTION_KEY`, required in production, 32 characters or more). Archives older than `BACKUP_RETENTION_DAYS` (30) are removed. Without a key the job is skipped. `pg_dump` must be on the path of the API image (or set `BACKUP_PG_DUMP`, for example `docker exec rms-postgres-1 pg_dump` locally). Copy `BACKUP_DIR` off the server.
- **Restore.** `pnpm backup:restore <file> --verify` checks an archive. `pnpm backup:restore <file> --out=./restore` unpacks it and prints the `pg_restore` command. Add `--to-storage` to also upload the files into the configured store (the local folder or the bucket). Keep the key somewhere other than the server, without it an archive cannot be read.
- **File storage.** `STORAGE_DRIVER=local` keeps uploads under `LOCAL_STORAGE_DIR`. `STORAGE_DRIVER=s3` keeps them in an S3 compatible bucket (AWS S3 or Cloudflare R2, see `.env.example`). The API checks the bucket at startup and refuses to start if it is not reachable. Uploads, signed downloads, PDF logos, the seed, backups and restores all go through the same store. `docker compose up -d` also starts a local S3 server on port 9090 (bucket `rms`) to try the S3 driver.
- **Email.** `EMAIL_DRIVER=log` writes emails to the API log. `EMAIL_DRIVER=smtp` sends them through any SMTP server (Resend, Amazon SES, see `.env.example`). Locally, point it at Mailpit (`SMTP_HOST=localhost`, `SMTP_PORT=1025`) and read every email, with reset links and attached statements, at http://localhost:8025. Monthly statements and settlement letters are attached as PDFs. A failed send is retried 3 times, then marked FAILED with the reason.
- **SMS and WhatsApp (not used for now).** The seed has only email and in app templates, so no text message is queued. To turn them on later, add the rows in `TEXT_TEMPLATES` (`prisma/seed/catalog.ts`) to `NotificationTemplate` and set a driver. `SMS_DRIVER=notifylk` (Sri Lanka) or `twilio`, `WHATSAPP_DRIVER=meta` (WhatsApp Cloud API). WhatsApp messages go out as one approved template with the text as its variable, the template to create is described in `.env.example`. With the default `log` drivers the messages are written to the API log. A message the provider accepts is SENT. A wrong number or a refused request fails at once with the reason, an outage is retried up to 3 times.
- **Rate limits.** Login, forgot, reset and set password allow `AUTH_RATE_LIMIT_PER_MINUTE` attempts per route and IP. Every other route allows `API_RATE_LIMIT_PER_MINUTE` (600) requests per IP per minute. Both answer 429 `TOO_MANY_ATTEMPTS`. `/health` is not limited.
- **API docs.** Swagger at `/api/docs` is on by default outside production. Set `API_DOCS_ENABLED=true` to expose it in production.

## Deploy on Vercel

For a demo or in-house use the API also runs as a Vercel Function with a Neon database: `VERCEL=1` (set by Vercel) turns off BullMQ and Redis, the jobs run from Vercel Cron (`vercel.json`, `GET /api/v1/cron/nightly` and `/cron/morning` with `CRON_SECRET`), queued messages are sent before the function freezes, and `STORAGE_DRIVER=database` keeps files in Postgres. Step by step: [docs/deploy-vercel.md](../docs/deploy-vercel.md).

## Run the frontend against this API

In `frontend/.env.local`:

```
NEXT_PUBLIC_USE_MOCKS=false
NEXT_PUBLIC_API_URL=http://localhost:4000
```

Restart `pnpm dev` after changing these, and unregister the mock service worker in the browser
(DevTools, Application, Service Workers) if the app ever ran in mock mode. See handover section 1.5.

## Layout

```
src/
  main.ts, app.setup.ts     bootstrap: prefix, CORS, helmet, pipes, filter, Swagger
  config/env.ts             environment validation
  contract/types.ts         copy of the frontend contract (do not edit)
  common/                   money, dates and clock, domain rules, errors, validation,
                            pagination, auth guard and decorators, audit, document numbers
  prisma/, redis/           database and Redis clients
  health/                   GET /health
  auth, users, properties, tenants, leases, billing, rent-revision, penalties,
  notifications, maintenance, expenses, inventory, settlements, reports,
  dashboard, jobs, files    one module per area (handover 1.2)
prisma/
  schema.prisma             data model (handover 8)
  migrations/               the first one also holds partial indexes and append only triggers
  seed.ts, seed/            seed script and reference data (handover 9)
test/                       e2e tests (Supertest)
```

## Conventions

- Money is integer cents in the API (`...Cents`) and `NUMERIC(12,2)` in the database. Convert only with
  `toCents` and `fromCents` in `src/common/money/money.ts`. Rates are integer basis points. Round half up.
- "Today" is the Colombo calendar date from `ClockService`, never `new Date()` in business code.
  Timestamps are serialised with the `+05:30` offset, calendar dates as `YYYY-MM-DD`.
- Errors are always `{ statusCode, code, message, errors? }`. Throw `Errors.*` from
  `src/common/errors/api-error.ts`. Validation failures are 422 with dotted field paths.
- Every endpoint needs a user unless marked `@Public()`. Restrict roles with `@Roles(...)`.
- Write an audit row with `AuditService.record(tx, ...)` in the same transaction as the change.
- No em dash characters and no AI attribution anywhere (see the root `CLAUDE.md`).
- Branches `feature/be-<module>`, Conventional Commits such as `feat(backend): add invoice generation job`.

## Contract

`src/contract/types.ts` is a copy of `frontend/src/lib/api/types.ts`. Never edit the copy. When the contract
changes, run `pnpm contract:sync`. CI runs `pnpm contract:check` and fails on drift, and a unit test checks
that every Prisma enum lists exactly the contract values. Contract changes follow handover section 1.4.
