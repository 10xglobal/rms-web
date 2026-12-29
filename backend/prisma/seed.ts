/**
 * Seed (handover section 9). Usage:
 *   pnpm seed          seed an empty database
 *   pnpm seed:reset    wipe every table, then seed (the Playwright tests mutate data)
 *
 * Seeds the demo logins, reference data, units, tenants, leases and agreements, then replays 13
 * months of billing history through the real BillingEngine (handover 9.4).
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { storageOptions } from '../src/config/env';
import { createObjectStore } from '../src/files/object-store';
import { DEMO_TENANTS, EXPENSE_CATEGORIES, PROPERTY, ROLE_DEFS, STAFF, TEMPLATES } from './seed/catalog';
import { seedHistory } from './seed/history';
import { seedExpenses } from './seed/operations';
import { seedPortfolio } from './seed/portfolio';

// Seeding a hosted database from a PC (for example Neon in Singapore) adds a round trip to every
// query, so a transaction can outlast Prisma's 5 second default. Locally this changes nothing.
const prisma = new PrismaClient({ transactionOptions: { maxWait: 30_000, timeout: 300_000 } });
// Seed files go through the same store as the API (local folder, S3 bucket or the database, from .env).
const store = createObjectStore(storageOptions(process.env), prisma);

async function wipe(): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  // TRUNCATE does not fire the append only row triggers on LedgerEntry and AuditLog.
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  // The File rows are gone, so their bytes are orphans. Remove only keys this app writes
  // (`seed/...` and the `YYYY-MM/...` upload folders), never anything else in a shared bucket.
  const prefixes = new Set((await store.list()).map((o) => o.key.split('/')[0]).filter((p) => p === 'seed' || /^\d{4}-\d{2}$/.test(p)));
  let removed = 0;
  for (const prefix of prefixes) removed += await store.removePrefix(`${prefix}/`);
  if (removed) console.log(`Removed ${removed} stored files (${store.driver}).`);
}

async function seedReference(): Promise<void> {
  await prisma.property.create({ data: PROPERTY });
  await prisma.billingSettings.create({ data: { id: 1 } });
  await prisma.reminderSchedule.create({ data: { id: 1 } });
  for (const [code, def] of Object.entries(ROLE_DEFS)) {
    await prisma.roleRecord.create({ data: { code: code as keyof typeof ROLE_DEFS, ...def } });
  }
  await prisma.expenseCategory.createMany({ data: EXPENSE_CATEGORIES });
  await prisma.notificationTemplate.createMany({ data: TEMPLATES.map((t) => ({ ...t, active: true })) });
}

/** Business date the demo is built around: CLOCK_NOW when set, otherwise today in Colombo. */
function seedToday(): string {
  const at = process.env.CLOCK_NOW ? new Date(process.env.CLOCK_NOW) : new Date();
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(at);
}

/**
 * Password of every demo login. Read from SEED_PASSWORD (backend/.env, never committed) because the
 * repository is public: a password written here would open any database seeded with it.
 */
function seedPassword(): string {
  const value = process.env.SEED_PASSWORD?.trim() ?? '';
  if (value.length < 8) {
    throw new Error('Set SEED_PASSWORD in backend/.env (8 or more characters) to the password the demo logins should get.');
  }
  return value;
}

async function seedUsers(): Promise<void> {
  const passwordHash = await argon2.hash(seedPassword(), { type: argon2.argon2id });
  const now = Date.now();
  const daysAgo = (days: number) => new Date(now - days * 86_400_000);

  for (const [index, staff] of STAFF.entries()) {
    await prisma.user.create({
      data: {
        ...staff,
        email: staff.email.toLowerCase(),
        passwordHash,
        status: 'ACTIVE',
        createdAt: daysAgo(540 - index * 30),
        lastLoginAt: daysAgo(index % 4),
      },
    });
  }

  const manager = await prisma.user.findUniqueOrThrow({ where: { email: 'manager@rms.lk' } });
  const settings = await prisma.billingSettings.findUniqueOrThrow({ where: { id: 1 } });
  const portfolio = await seedPortfolio(prisma, {
    today: seedToday(),
    store,
    managerId: manager.id,
    defaultIncreaseBps: settings.rentIncreaseBps,
  });

  for (const [index, demo] of DEMO_TENANTS.entries()) {
    await prisma.user.create({
      data: {
        name: demo.fullName,
        email: demo.login,
        phone: demo.phone,
        passwordHash,
        role: 'TENANT',
        status: 'ACTIVE',
        tenantId: portfolio.demoTenantIds[index],
        createdAt: daysAgo(420 - index * 120),
        lastLoginAt: daysAgo(1 + index),
      },
    });
  }
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@rms.lk' } });
  const accountant = await prisma.user.findUniqueOrThrow({ where: { email: 'accountant@rms.lk' } });
  const started = Date.now();
  const history = await seedHistory(prisma, {
    today: seedToday(),
    now: process.env.CLOCK_NOW ? new Date(process.env.CLOCK_NOW) : new Date(),
    leases: portfolio.seededLeases,
    accountantId: accountant.id,
    adminId: admin.id,
    adminName: admin.name,
    store,
  });
  console.log(
    `History: ${history.invoices} invoices, ${history.payments} payments, ${history.penalties} penalties, ` +
      `${history.revisions} revisions, ${history.ledgerRows} ledger rows, ${history.notifications} notifications (${Math.round((Date.now() - started) / 1000)}s).`,
  );
  const expenses = await seedExpenses(prisma, {
    today: seedToday(),
    accountantId: accountant.id,
    store,
  });
  const [jobs, allExpenses] = await Promise.all([prisma.maintenanceJob.count(), prisma.expense.count()]);
  console.log(`Operations: ${jobs} maintenance jobs, ${allExpenses} expenses (${expenses} operating, the rest from repairs).`);
  const [inspections, settlements] = await Promise.all([prisma.inspection.count(), prisma.depositSettlement.groupBy({ by: ['status'], _count: true })]);
  console.log(
    `Inventory: ${history.inventoryItems} items, ${inspections} inspections, settlements ${settlements.map((s) => `${s.status} ${s._count}`).join(', ')}.`,
  );
  console.log(
    `Portfolio: ${portfolio.units} units, ${portfolio.tenants} tenants, ${portfolio.leases} leases, ${portfolio.agreements} agreement files.`,
  );
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: NODE_ENV is production.');
  }
  seedPassword(); // Fail before --reset wipes anything.
  await store.init();
  const reset = process.argv.includes('--reset');
  if (reset) {
    await wipe();
  } else if ((await prisma.user.count()) > 0) {
    console.log('Database already has data. Use `pnpm seed:reset` to wipe and reseed.');
    return;
  }
  await seedReference();
  await seedUsers();
  console.log(`Seeded ${STAFF.length + DEMO_TENANTS.length} demo logins (password from SEED_PASSWORD) and reference data.`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
