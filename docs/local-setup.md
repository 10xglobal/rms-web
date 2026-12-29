# Local setup: run RMS on your machine

This guide takes a fresh clone of `develop` to the full app (frontend plus real backend) running on your machine with demo data. It takes about 15 minutes the first time.

## 1. What you need

| Tool | Version | Check with |
| ---- | ------- | ---------- |
| Git | any recent | `git --version` |
| Node.js | 20 or later | `node -v` |
| pnpm | 10 | `pnpm -v` (install with `corepack enable` or `npm i -g pnpm@10`) |
| Docker Desktop | any recent, and running | `docker info` |

Docker runs the database and helper services. Nothing else needs to be installed (no local PostgreSQL, Redis or mail server).

## 2. Get the code

```bash
git clone https://github.com/10xglobal/rms-web.git
cd rms-web
git checkout develop
git pull
```

## 3. Start the backend (API)

Open a terminal in the project folder:

```bash
cd backend
cp .env.example .env          # first time only, the defaults work locally
pnpm install                  # also generates the Prisma client (postinstall)
docker compose up -d          # Postgres (5433), Redis (6379), S3 test server (9090), Mailpit (1025 and 8025)
pnpm db:deploy                # create or update the database tables
pnpm seed:reset               # load the demo data (wipes the local database first)
pnpm start:dev                # API on http://localhost:4000
```

Leave this terminal open. The API is ready when it prints `RMS API listening on http://localhost:4000/api/v1`.

Check it: http://localhost:4000/api/v1/health should answer, and the API docs are at http://localhost:4000/api/docs.

## 4. Start the frontend (web app)

Create `frontend/.env.local` with these two lines, so the app talks to the real API instead of mock data:

```
NEXT_PUBLIC_USE_MOCKS=false
NEXT_PUBLIC_API_URL=http://localhost:4000
```

Then, in a second terminal:

```bash
cd frontend
pnpm install
pnpm dev                      # web app on http://localhost:3000
```

Open http://localhost:3000 and log in with one of the users below.

## 5. Demo users

Every password is **`demo1234`**.

| Role | Email | Name | What to try |
| ---- | ----- | ---- | ----------- |
| Super Admin | `admin@rms.lk` | Nimal Perera | Everything, including Settings, Users and roles |
| Manager | `manager@rms.lk` | Sanduni Fernando | Units, tenants, leases, maintenance, settlements |
| Manager | `harini@rms.lk` | Harini Abeywickrama | Second manager |
| Accountant | `accountant@rms.lk` | Kasun Jayasuriya | Invoices, payments, penalties, expenses, reports |
| Maintenance (technician) | `maintenance@rms.lk` | Ruwan Silva | Assigned repair jobs, inspections |
| Maintenance (technician) | `chaminda@rms.lk` | Chaminda Rathnayake | Second technician |
| Tenant | `tenant@rms.lk` | Dilani Wickramasinghe (unit B-404) | Fully paid tenant |
| Tenant | `tenant2@rms.lk` | Hasini Karunaratne (unit A-304) | Owes rent, moving out, settlement waiting for her signature |

The role values the API returns are `SUPER_ADMIN`, `MANAGER`, `ACCOUNTANT`, `MAINTENANCE` and `TENANT`.

Tips:

- Use a second browser or a private window to be logged in as two users at once.
- For the phone layout, open DevTools (F12) and turn on the device toolbar (Ctrl+Shift+M).
- 5 wrong passwords in a row lock an account for 15 minutes. `pnpm seed:reset` clears it.

## 6. See the emails the app sends (optional)

By default emails are only written to the API terminal. To read them in a real inbox, set these in `backend/.env` and restart the API:

```
EMAIL_DRIVER=smtp
SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_SECURE=false
```

Then open Mailpit at http://localhost:8025. Receipts, invites, password resets and statements (with the PDF attached) land there. Nothing leaves your machine.

Tenants get every message by email and in the app. SMS and WhatsApp are not used for now, so no text message is created.

## 7. Everyday use

Start:

```bash
# Docker Desktop must be running
cd backend && docker compose up -d && pnpm start:dev
cd frontend && pnpm dev
```

Stop: press Ctrl+C in both terminals, then `docker compose stop` in `backend` if you want to free the ports.

After pulling new changes:

```bash
cd backend && pnpm install && pnpm db:deploy
cd frontend && pnpm install
```

Fresh demo data at any time (wipes your local changes): `cd backend && pnpm seed:reset`.

## 8. Run only the frontend with mock data

No Docker or backend needed. Leave `NEXT_PUBLIC_USE_MOCKS=true` (or delete `frontend/.env.local`) and run `pnpm dev` in `frontend`. The same logins work against built-in mock data.

## 9. Tests (optional)

```bash
cd backend
pnpm test                     # unit tests
pnpm test:e2e                 # API tests against the rms_test database
pnpm lint && pnpm typecheck
```

Playwright smoke tests against the real backend (optional). Build and serve the frontend on port 3100 with `NEXT_PUBLIC_USE_MOCKS=false`, then run each project on its own, with `--workers=1` and a fresh `pnpm seed:reset` before each (the tests record a payment and complete a settlement, and parallel workers can hit the login rate limit and time out):

```bash
cd backend && pnpm seed:reset
cd frontend && npx playwright test --project=mobile --workers=1
cd backend && pnpm seed:reset
cd frontend && npx playwright test --project=desktop --workers=1
```

The full steps are in the "Playwright against the real backend" part of [frontend/README.md](../frontend/README.md).

## 10. Test on a phone (optional)

One cloudflared tunnel to port 3000 gives the phone an HTTPS address for the whole app. With `PHONE_TUNNEL=true`, the web app passes `/api/v1` on to the API on `http://localhost:4000`, so the phone talks to one address only and the login cookie works. Without the variable, nothing changes.

**The tunnel address is public.** Anyone who has it can reach your local app, and the demo passwords are in this guide. Do not share it, use demo data only, and stop the tunnel when you finish.

Before you start: finish sections 3 and 4 once (`frontend/.env.local` must have `NEXT_PUBLIC_USE_MOCKS=false`), install cloudflared (`winget install --id Cloudflare.cloudflared` on Windows, `brew install cloudflared` on macOS), and stop any `pnpm dev` or `pnpm start:dev` that is already running. The commands are for PowerShell. In bash or zsh, put the variable in front of the command instead, for example `PHONE_TUNNEL=true pnpm dev`.

1. Terminal 1, start the tunnel and leave it open:

   ```powershell
   cloudflared tunnel --url http://localhost:3000
   ```

   Copy the address it prints, `https://<random-words>.trycloudflare.com`. It is different every time.

2. Terminal 2, start the API with that address (no slash at the end). The API uses it to build photo and file links, so without it uploaded photos do not show on the phone:

   ```powershell
   cd backend
   docker compose up -d
   $env:PUBLIC_API_URL="https://<random-words>.trycloudflare.com"
   pnpm start:dev
   ```

3. Terminal 3, start the web app:

   ```powershell
   cd frontend
   $env:PHONE_TUNNEL="true"
   pnpm dev
   ```

4. Open the tunnel address on the phone (mobile data or any Wi-Fi). The first load of each page takes a while because the development server builds it on demand.

Check these three:

1. **Login:** sign in as `manager@rms.lk` with `demo1234`. You land on the dashboard.
2. **Reload:** reload the page. You stay signed in.
3. **Photo upload:** open Maintenance, open a job that is not cancelled, tap **Take photo** (or the upload button next to it). The photo appears under Photos.

To finish, press Ctrl+C in all three terminals. The `$env:` values last until you close the terminal; to reuse one for normal work, run `Remove-Item Env:PHONE_TUNNEL` in the web terminal and `Remove-Item Env:PUBLIC_API_URL` in the API terminal. Restart the tunnel and you get a new address, so restart the API with it too.

## 11. If something goes wrong

| Problem | Fix |
| ------- | --- |
| `failed to connect to the docker API` | Docker Desktop is not running. Start it and wait until it says running. |
| Port 5433, 6379, 9090, 1025 or 8025 already in use | Another program or an old container uses it. Stop it, or run `docker compose down` and `docker compose up -d` again. |
| Login says "Could not reach the server" | The API is not running (check the backend terminal), or the page has been open a long time: reload with F5. |
| The app still shows mock data, or logins behave oddly after switching from mock mode | Check `frontend/.env.local`, restart `pnpm dev`, then in the browser open DevTools, Application, Service Workers and click Unregister, then reload. |
| Browser console shows a CORS error | The app must run on port 3000, 3001 or 3100 (Playwright). Other ports need adding to `FRONTEND_ORIGIN` in `backend/.env`. A `.env` copied before 28 Dec 2026 lacks 3100. |
| `pnpm seed:reset` or the API says the Prisma client is not generated, or a table is missing from it | Run `pnpm exec prisma generate` in `backend` (`pnpm install` does it too since 28 Dec 2026). |
| `pnpm build` in `frontend` fails fetching the Google font | Run it as `NEXT_TURBOPACK_EXPERIMENTAL_USE_SYSTEM_TLS_CERTS=1 pnpm build`. Only needed for a production build, not for `pnpm dev`. |
| `pnpm seed:reset` refuses to run | It never runs with `NODE_ENV=production`. Remove that from `backend/.env`. |
| On a phone, login says "Could not reach the server" | The web app was started without `PHONE_TUNNEL=true`, or the API is not running. |
| On a phone, photos upload but show as broken images | Start the API with `PUBLIC_API_URL` set to the current tunnel address (section 10, step 2), then reload. |
| Database errors after a pull | Run `pnpm db:deploy` in `backend`, then `pnpm seed:reset` if the data looks wrong. |

More detail on the backend (scripts, jobs, storage, email, SMS, backups) is in [backend/README.md](../backend/README.md).
