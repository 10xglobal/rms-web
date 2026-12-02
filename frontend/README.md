# RMS Frontend

Next.js 15 (App Router), TypeScript strict, Tailwind CSS v4, TanStack Query and Table, React Hook Form with Zod, Recharts.

## Run

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Demo logins (mock mode, any password of 4+ characters): admin@rms.lk, manager@rms.lk, accountant@rms.lk, maintenance@rms.lk, tenant@rms.lk.

## Scripts

- `pnpm lint`: ESLint plus a check that fails if the em dash character appears in `src`
- `pnpm typecheck`, `pnpm build`, `pnpm format`
- `pnpm test`: Vitest unit tests for the business rules, the seed data, the mock API and a check that `docs/api-contract.md` lists every mock endpoint

## Structure

- `src/app/(auth)`, `src/app/(dashboard)`: routes
- `src/components/ui`: primitives. `src/components/common`: reusable product components. `src/components/layout`: app shell
- `src/features/<module>`: components, hooks, schemas per module
- `src/lib/api`: the only way to reach the backend (mock backed while `NEXT_PUBLIC_USE_MOCKS=true`). Contract: `types.ts` and `docs/api-contract.md`
- `public/sw.js`: PWA service worker (offline page). It also imports the MSW worker, MSW registers it. Icons and splash images come from `node scripts/generate-pwa-assets.mjs`
- `src/mocks`: MSW mock backend (seed data, business rules engine, handlers). Only loaded when mocks are on
- `src/lib/auth`: session, role based navigation. `src/lib/utils`: `cn`, money (integer cents), dates (Asia/Colombo)
- Design tokens are CSS variables in `src/app/globals.css`, so dark mode can be added by overriding them under `.dark`.
