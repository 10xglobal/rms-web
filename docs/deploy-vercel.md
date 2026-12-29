# Deploy RMS on Vercel with Neon (demo or in-house use)

This puts the whole app online for free: the frontend and the API as two Vercel projects from this
repository, and the database on Neon. Files (photos, PDFs, agreements) are stored in the database, so
no other account is needed. It takes about 30 minutes the first time.

For the client's real production system, use a server in the client's own account instead (see the
technical proposal). Vercel's free Hobby plan is for non-commercial use only.

## What is different from running on a server

| Area | On a server | On Vercel |
| ---- | ----------- | --------- |
| Nightly jobs | BullMQ on Redis, at their exact times | Vercel Cron, two batches a day, each somewhere inside its hour (free plan limit) |
| Message sending | Every minute | Right after each action, plus a retry run twice a day |
| Files | Disk or S3 bucket | Postgres table `StoredBlob` |
| Backups | Encrypted nightly archive with `pg_dump` | Not run. Neon keeps its own restore history |
| Redis | Needed | Not needed |
| Uploads | Up to 10 MB | Up to about 4.5 MB (Vercel request limit) |
| First request after idle | Instant | A few seconds while the function starts |

The two cron batches (times in Sri Lanka):

- **nightly**, 00:30 to 01:29: status sync, rent invoices, penalties, rent revisions, and on the 1st the recurring expenses and monthly statements.
- **morning**, 08:30 to 09:29: lease expiry alerts and payment reminders.

## 1. Create the Neon database

1. Sign in at https://neon.tech and create a project.
   - Postgres version: 16 or 17.
   - Region: **AWS Asia Pacific (Singapore)**, the closest to Sri Lanka and the same region as the API.
2. Open **Connect** and copy two connection strings:
   - **Pooled** (the host name contains `-pooler`). The API uses this one.
   - **Direct** (turn "Connection pooling" off). Your PC uses this one for migrations and the seed.
3. Add Prisma's settings to the end of each:
   - Pooled: `...?sslmode=require&pgbouncer=true&connect_timeout=15`
   - Direct: `...?sslmode=require&connect_timeout=15`

Keep both strings private. Never commit them or paste them in chat.

## 2. Create the tables and the demo data (from your PC)

In `backend`, with the direct string (Git Bash):

```bash
cd backend
export DATABASE_URL='<direct connection string>'
export STORAGE_DRIVER=database
pnpm db:deploy          # creates the tables
export SEED_PASSWORD='<a strong password, shared privately>'
pnpm seed:reset         # demo data and the 8 demo logins with SEED_PASSWORD, a few minutes
unset DATABASE_URL STORAGE_DRIVER SEED_PASSWORD
```

Run `pnpm db:deploy` the same way again whenever a pull brings a new migration.

## 3. Create three secrets

Run this three times and keep the values for the next step:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 4. Deploy the API

1. At https://vercel.com, **Add New, Project**, import the `rms-web` repository.
2. **Root Directory:** `backend`. **Framework Preset:** NestJS (detected).
3. **Environment Variables:**

   | Name | Value |
   | ---- | ----- |
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | the **pooled** Neon string |
   | `STORAGE_DRIVER` | `database` |
   | `JWT_ACCESS_SECRET` | secret 1 |
   | `FILE_URL_SECRET` | secret 2 |
   | `CRON_SECRET` | secret 3 |
   | `PUBLIC_API_URL` | optional on Vercel: unset, the API uses its production domain (in a preview, the preview address). Set it when you add your own domain |
   | `FRONTEND_ORIGIN` | `https://<web project>.vercel.app` (fill in after step 5) |
   | `TRUST_PROXY_HOPS` | `1` |
   | `EMAIL_DRIVER` | `log` for now (see step 7) |
   | `API_DOCS_ENABLED` | `true` if you want Swagger at `/api/docs` |

4. **Deploy.** Photo and file links are built on the production domain, so there is nothing to fill in afterwards.
5. Check `https://<api project>.vercel.app/api/v1/health`. It should show `"database":"up","redis":"off"`.

`vercel.json` in `backend` registers the two cron jobs and runs the functions in Singapore (`sin1`).
Vercel sends `CRON_SECRET` with every cron call; anyone else gets 401.

## 5. Deploy the frontend

1. **Add New, Project**, import the same repository again.
2. **Root Directory:** `frontend`. **Framework Preset:** Next.js.
3. **Environment Variables:**

   | Name | Value |
   | ---- | ----- |
   | `NEXT_PUBLIC_USE_MOCKS` | `false` |
   | `API_PROXY_URL` | `https://<api project>.vercel.app` |
   | `NEXT_PUBLIC_API_URL` | `https://<web project>.vercel.app`, this project's **own** URL (fill in after the first deploy) |

4. **Deploy**, copy the URL, set `NEXT_PUBLIC_API_URL` to it and redeploy (it is read at build time).

With `API_PROXY_URL` set, the frontend passes every `/api/v1/*` request on to the API, so the browser
only ever talks to the frontend's address. The login cookie is then first party and works in every
browser, Safari and iPhone included.

## 6. Connect the two

1. In the API project, set `FRONTEND_ORIGIN` to the frontend URL (no trailing slash) and redeploy.
2. Open the frontend URL and log in as `admin@rms.lk` with the seed password.
3. In the API project, **Settings, Cron Jobs**: both jobs are listed. Press **Run** on `morning` to try it.

By default Vercel deploys production from the `main` branch. To deploy from `develop` instead, change
**Settings, Git, Production Branch** in both projects.

## 7. Real email (optional)

With `EMAIL_DRIVER=log` emails only appear in the API logs (Vercel, Logs). To send them, for example with Resend:

| Name | Value |
| ---- | ----- |
| `EMAIL_DRIVER` | `smtp` |
| `SMTP_HOST` | `smtp.resend.com` |
| `SMTP_PORT` | `465` |
| `SMTP_SECURE` | `true` |
| `SMTP_USER` | `resend` |
| `SMTP_PASSWORD` | the Resend API key |
| `EMAIL_FROM` | an address on a domain verified in Resend |

The demo data uses real looking tenant email addresses. Do not turn on real email before replacing them with your own.

## Known limits

- **Without the proxy** (frontend `NEXT_PUBLIC_API_URL` pointing straight at the API), the login cookie crosses two `vercel.app` sites. That needs `REFRESH_COOKIE_SAMESITE=none` on the API, and Safari still blocks it, so Safari users would be logged out after 15 minutes. Keep the proxy setup from step 5.
- **Photos over about 4.5 MB** are refused by Vercel. Phone photos are often 3 to 6 MB, so resizing images in the browser before upload is the fix (frontend change, Dunith).
- **Neon free plan** storage is small (about half a GB). The demo data with its files uses a few MB.
- **Cron timing** is within the hour, and only the two batches run. A missed day can be replayed with `curl -H "Authorization: Bearer <CRON_SECRET>" "https://<api>/api/v1/cron/nightly?date=YYYY-MM-DD"`.
