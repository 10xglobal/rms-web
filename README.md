# Rental Management System (RMS)

A web-based Rental Management System for a housing complex. It manages tenants, leases, rental billing, penalties, maintenance, expenses, unit inventory, deposit settlements, notifications and financial reporting.

## Folder structure

```
rms-web/
  frontend/   Next.js web app (TypeScript)
  backend/    NestJS REST API
  docs/       Requirements, technical proposal, design references, API contract
  CLAUDE.md   Permanent project rules
```

## Local setup

To run the whole app (frontend plus backend with demo data and demo logins) on your machine, follow [docs/local-setup.md](docs/local-setup.md).

## Running the frontend

The frontend is scaffolded in a later step. Once it exists:

```bash
nvm use            # Node 20, see .nvmrc
cd frontend
npm install
npm run dev
```

Until the backend is available, the app runs against mock data through the typed API layer in `frontend/src/lib/api`.

## Owners

| Area     | Owner  |
| -------- | ------ |
| Frontend | Dunith |
| Backend  | Dasun  |
