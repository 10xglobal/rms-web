# RMS Frontend

Web-based Rental Management System for a housing complex. Mobile first PWA: most users (managers, accountants, maintenance staff and tenants) work on phones, so every screen is built for 360 to 430px first and enhanced at 768px and 1280px.

Stack: Next.js 15 (App Router), React 19, TypeScript strict, Tailwind CSS v4, TanStack Query and Table, React Hook Form with Zod, Recharts, MSW for the mock backend.

## Setup

Requirements: Node 20 or newer and pnpm.

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Open http://localhost:3000. With the default environment the whole app runs against the in-browser mock backend, so nothing else needs to be running.

## Environment variables

| Variable                | Default                 | Purpose                                                                                                                                                   |
| ----------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_USE_MOCKS` | `true`                  | `true`: MSW answers every API call in the browser with seeded demo data. `false`: requests go to the real backend and the MSW code is not bundled at all. |
| `NEXT_PUBLIC_API_URL`   | `http://localhost:4000` | Origin of the backend (no `/api/v1`, the client adds it). Only used when mocks are off.                                                                   |

Both are inlined at build time, so change them before `pnpm build`.

## Demo logins

Mock mode accepts any password of 4 or more characters.

| Email                | Role        | Access                                             |
| -------------------- | ----------- | -------------------------------------------------- |
| `admin@rms.lk`       | Super Admin | Everything, including user management              |
| `manager@rms.lk`     | Manager     | Everything except user management                  |
| `accountant@rms.lk`  | Accountant  | Billing, penalties, expenses, settlements, reports |
| `maintenance@rms.lk` | Maintenance | Units, maintenance jobs, inventory and inspections |
| `tenant@rms.lk`      | Tenant      | Tenant portal, all paid up                         |
| `tenant2@rms.lk`     | Tenant      | Tenant portal, owes rent                           |

Mock data lives in memory and resets on every full page load.

## Scripts

| Script           | What it does                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| `pnpm dev`       | Dev server with Turbopack                                                                               |
| `pnpm build`     | Production build                                                                                        |
| `pnpm start`     | Serve the production build                                                                              |
| `pnpm lint`      | ESLint, plus a check that fails if the em dash character appears in `src`                               |
| `pnpm typecheck` | `tsc --noEmit`                                                                                          |
| `pnpm test`      | Vitest unit tests: money, dates, penalties, allocation, settlements, seed data, mock API, API contract  |
| `pnpm test:e2e`  | Playwright smoke tests (phone and desktop). Builds and serves the app on port 3100 if it is not running |
| `pnpm format`    | Prettier. Prefer `npx prettier --write <files>` on the files you changed                                |

First run of the end to end tests needs a browser: `npx playwright install chromium`.

### Playwright against the real backend

The default run uses the mock API. To run the smoke tests against the real backend (see docs/local-setup.md), start the API, build the app with `NEXT_PUBLIC_USE_MOCKS=false NEXT_PUBLIC_API_URL=http://localhost:4000 pnpm build`, serve it with `pnpm start -p 3100`, then run one project at a time with a single worker and a fresh seed before each:

```bash
cd backend && pnpm seed:reset
cd frontend && E2E_PASSWORD=<SEED_PASSWORD> npx playwright test --project=mobile --workers=1
cd backend && pnpm seed:reset
cd frontend && E2E_PASSWORD=<SEED_PASSWORD> npx playwright test --project=desktop --workers=1
```

`E2E_PASSWORD` is the seed password from `backend/.env`. Without it the tests type a dummy password, which only mock mode accepts.

Always pass `--workers=1`. The tests change data (a payment, a settlement) and log in many times, and the API allows 20 logins per minute per IP. With parallel workers the accessibility test can time out against the real backend. Port 3100 must be in `FRONTEND_ORIGIN` in `backend/.env` (it is in `.env.example`).

## Folder structure

```
src/
  app/                 Routes. (auth) = login, forgot password. (dashboard) = everything behind the shell.
                       Also not-found, error and global-error pages, manifest and root layout.
  components/
    ui/                Primitives (button, input, dialog, sheet, tabs, ...)
    common/            Product components: DataTable (cards below md), KpiCard, StatusBadge,
                       StepPipeline, Fab, PullToRefresh, FileUpload, SignaturePad, skeletons
    layout/            App shell: sidebar (lg and up), bottom tab bar, More sheet, top bar
  features/<module>/   components, hooks, schemas and lib (pure business helpers) per module:
                       auth, billing, dashboard, expenses, inventory, leases, maintenance,
                       notifications, penalties, portal, reports, settings, settlements, tenants, units
  lib/
    api/               The only way the UI reaches the backend: client, errors, services, types.ts
    auth/              Session provider and role based navigation (MOBILE_TABS lives in navigation.ts)
    query/             Query invalidation helpers
    utils/             cn, money (integer cents), dates (Asia/Colombo)
  mocks/               MSW mock backend: seed data, rules engine, handlers. Loaded only when mocks are on
e2e/                   Playwright smoke tests
public/                sw.js (PWA worker, also hosts MSW), offline.html, icons, splash images
scripts/               PWA asset generator, em dash check
```

Design tokens (navy and amber palette) are CSS variables in `src/app/globals.css`.

## How the mocks work

1. All screens call typed services from `src/lib/api` (for example `invoicesApi.list()`), never `fetch` directly.
2. With `NEXT_PUBLIC_USE_MOCKS=true`, `src/components/providers.tsx` dynamically imports `src/mocks/browser.ts` and starts the MSW worker before the first request. Requests stay same origin and the worker answers them.
3. `src/mocks/seed` builds a deterministic Sri Lankan data set (units, tenants, leases, invoices, payments, jobs, inspections, settlements). `src/mocks/domain` holds the business rules (allocation, penalties, settlements) and `src/mocks/server/handlers` maps them to `/api/v1` endpoints with the same validation and error shapes the backend will use.
4. The MSW worker is hosted by `public/sw.js`, the PWA service worker, so there is one registration on the scope. Never register a second worker.
5. With `NEXT_PUBLIC_USE_MOCKS=false` the mock branch is removed at build time: no MSW code is downloaded.

The contract the backend implements is `src/lib/api/types.ts` together with `docs/api-contract.md`. Keep them in sync, a test fails if a mock endpoint is missing from the document, and log every change in `docs/backend-notes.md`.

## Conventions

- Money is integer cents everywhere and formatted as `Rs. 125,000.00`. Dates show as `02 Dec 2026` in Asia/Colombo.
- Tailwind breakpoints are min-width only (`sm:`, `md:`, `lg:`). Touch targets are at least 44px.
- Do not use the em dash character anywhere, `pnpm lint` enforces it in `src`.
