import { Injectable, Logger } from '@nestjs/common';
import { BillingEngine } from '../billing/billing-engine';
import { ClockService } from '../common/time/clock.service';
import { addDays, addPeriods, colomboAt, dayOfMonth, dbDate, type IsoDate, monthOf, startOfColomboDay } from '../common/time/dates';
import { postRecurringExpenses } from '../expenses/recurring-expenses';
import { NotificationDispatcher } from '../notifications/dispatcher.service';
import { Notifier } from '../notifications/notifier';
import { PrismaService } from '../prisma/prisma.service';
import { BackupService } from '../backup/backup.service';
import { ReportsService } from '../reports/reports.service';

/**
 * The nightly jobs (handover 5), in their run order. Each takes the business date as a parameter,
 * so a missed or past day can be replayed with `pnpm job:run <name> --date=YYYY-MM-DD`.
 */
export const JOBS = {
  'sync-statuses': { cron: '5 0 * * *', time: '00:05:00' },
  'generate-invoices': { cron: '30 0 * * *', time: '00:30:00' },
  'accrue-penalties': { cron: '0 1 * * *', time: '01:00:00' },
  'rent-revision': { cron: '30 1 * * *', time: '01:30:00' },
  'recurring-expenses': { cron: '0 2 1 * *', time: '02:00:00' },
  backup: { cron: '0 3 * * *', time: '03:00:00' },
  'monthly-statements': { cron: '0 6 1 * *', time: '06:00:00' },
  'lease-expiry-alerts': { cron: '0 8 * * *', time: '08:00:00' },
  'payment-reminders': { cron: '0 9 * * *', time: '09:00:00' },
} as const;
export type JobName = keyof typeof JOBS;
export const JOB_NAMES = Object.keys(JOBS) as JobName[];

export function isJobName(value: string): value is JobName {
  return (JOB_NAMES as string[]).includes(value);
}

export type JobCounts = Record<string, number | string>;

export interface JobResult {
  name: JobName;
  date: IsoDate;
  /** True when the date already had a successful run and `force` was not given. */
  skipped: boolean;
  counts: JobCounts;
}

/** A RUNNING row older than this is treated as a crashed run and may be taken over. */
const STALE_MS = 60 * 60 * 1000;

@Injectable()
export class JobRunner {
  private readonly logger = new Logger('Jobs');

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: BillingEngine,
    private readonly notifier: Notifier,
    private readonly dispatcher: NotificationDispatcher,
    private readonly clock: ClockService,
    private readonly reports: ReportsService,
    private readonly backups: BackupService,
  ) {}

  /**
   * Runs one job for one business date and logs it to `JobRun`. A date that already succeeded is
   * skipped unless `force`, and every job is idempotent anyway, so a retry never duplicates money
   * records or messages. Errors are rethrown so the queue retries with backoff.
   */
  async run(name: JobName, date: IsoDate, opts: { force?: boolean } = {}): Promise<JobResult> {
    const key = { name_runDate: { name, runDate: dbDate(date) } };
    const existing = await this.prisma.jobRun.findUnique({ where: key });
    if (existing && !opts.force) {
      const running = existing.status === 'RUNNING' && this.clock.now().getTime() - existing.startedAt.getTime() < STALE_MS;
      if (existing.status === 'SUCCEEDED' || running) {
        return { name, date, skipped: true, counts: (existing.counts as JobCounts | null) ?? {} };
      }
    }
    const startedAt = this.clock.now();
    await this.prisma.jobRun.upsert({
      where: key,
      create: { name, runDate: dbDate(date), status: 'RUNNING', startedAt },
      update: { status: 'RUNNING', startedAt, finishedAt: null, error: null },
    });
    try {
      const counts = await this.execute(name, date);
      await this.prisma.jobRun.update({
        where: key,
        data: { status: 'SUCCEEDED', counts, finishedAt: this.clock.now() },
      });
      this.logger.log(`${name} ${date}: ${JSON.stringify(counts)}`);
      return { name, date, skipped: false, counts };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.jobRun.update({ where: key, data: { status: 'FAILED', error: message.slice(0, 2000), finishedAt: this.clock.now() } });
      this.logger.error(`${name} ${date} failed: ${message}`);
      throw error;
    }
  }

  /** The moment a job's records carry: now for today's run, the scheduled time for a replay. */
  private momentFor(name: JobName, date: IsoDate): Date {
    return date === this.clock.today() ? this.clock.now() : colomboAt(date, JOBS[name].time);
  }

  private async execute(name: JobName, date: IsoDate): Promise<JobCounts> {
    const at = this.momentFor(name, date);
    switch (name) {
      case 'sync-statuses': {
        // Must run before penalties: invoices flip to OVERDUE, leases past their end to EXPIRED.
        const invoices = await this.engine.syncInvoiceStatuses(this.prisma, date);
        const leases = await this.prisma.lease.updateMany({
          where: { status: 'ACTIVE', endDate: { lt: dbDate(date) } },
          data: { status: 'EXPIRED' },
        });
        return { invoices, leasesExpired: leases.count };
      }
      case 'generate-invoices': {
        // Acts on any day from the billing day to month end, so a missed night heals itself.
        const { billingDay } = await this.engine.rules(this.prisma);
        if (dayOfMonth(date) < billingDay) return { period: 'none', created: 0, skipped: 0 };
        const period = addPeriods(monthOf(date), 1);
        const result = await this.engine.generateInvoices(this.prisma, period, { issueDate: date, today: date, at });
        return { period, created: result.created.length, skipped: result.skipped };
      }
      case 'accrue-penalties':
        return { penalties: await this.engine.accruePenalties(this.prisma, date) };
      case 'rent-revision': {
        const revisions = await this.engine.applyRentRevisions(this.prisma, date);
        // A retry after a failed send finds no new revisions, so today's anniversaries are
        // announced again here. The dedupe key keeps that from sending twice.
        const todays = await this.prisma.rentRevision.findMany({
          where: { effectiveDate: dbDate(date), createdAt: { gte: startOfColomboDay(date), lt: startOfColomboDay(addDays(date, 1)) } },
          select: { id: true },
        });
        const ids = [...new Set([...revisions, ...todays.map((r) => r.id)])];
        let notices = 0;
        for (const id of ids) notices += await this.notifier.rentRevisionNotice(this.prisma, id, { date, at });
        this.dispatcher.kick();
        return { revisions: revisions.length, notifications: notices };
      }
      case 'recurring-expenses':
        // Posts the month's copies; safe on any day, a missed 1st heals on the next run.
        return { month: monthOf(date), posted: await postRecurringExpenses(this.prisma, date, at) };
      case 'backup':
        // Encrypted database and file archive, one per date, older ones pruned (30 days).
        return this.backups.run(date, at);
      case 'monthly-statements': {
        // Last month's statement for every live lease; a lease already sent for the period is skipped.
        const result = await this.reports.sendMonthlyStatements(date, at);
        this.dispatcher.kick();
        return result;
      }
      case 'lease-expiry-alerts': {
        const notifications = await this.notifier.leaseExpiryAlerts(this.prisma, date, { at });
        this.dispatcher.kick();
        return { notifications };
      }
      case 'payment-reminders': {
        const notifications = await this.notifier.paymentReminders(this.prisma, date, { at });
        this.dispatcher.kick();
        return { notifications };
      }
    }
  }
}
