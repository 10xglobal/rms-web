/**
 * Runs one scheduled job for one business date, outside the queue:
 *
 *   pnpm job:run <name> [--date=YYYY-MM-DD] [--force]
 *   pnpm job:run all --date=2026-12-25
 *
 * The date defaults to today in Colombo. `--force` reruns a date that already succeeded (every job
 * is idempotent, so that only picks up what is missing). `all` runs every job in nightly order.
 */
import { NestFactory } from '@nestjs/core';
import { isIsoDate } from '../common/time/dates';
import { ClockService } from '../common/time/clock.service';
import { NotificationDispatcher } from '../notifications/dispatcher.service';
import { isJobName, JOB_NAMES, JobRunner, type JobName } from './job-runner.service';

async function main(): Promise<void> {
  process.env.JOBS_ENABLED = 'false';
  const args = process.argv.slice(2);
  const name = args.find((a) => !a.startsWith('--'));
  const date = args.find((a) => a.startsWith('--date='))?.slice('--date='.length);
  const force = args.includes('--force');
  if (!name || (name !== 'all' && !isJobName(name))) {
    console.error(`Usage: pnpm job:run <${JOB_NAMES.join('|')}|all> [--date=YYYY-MM-DD] [--force]`);
    process.exit(2);
  }
  if (date !== undefined && !isIsoDate(date)) {
    console.error('Use --date=YYYY-MM-DD');
    process.exit(2);
  }
  // Imported late so JOBS_ENABLED is set before the config is validated.
  const { AppModule } = await import('../app.module');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  try {
    const runDate = date ?? app.get(ClockService).today();
    const names: JobName[] = name === 'all' ? JOB_NAMES : [name];
    for (const job of names) {
      const result = await app.get(JobRunner).run(job, runDate, { force });
      console.log(`${job} ${runDate}: ${result.skipped ? 'already done, skipped (use --force to rerun)' : JSON.stringify(result.counts)}`);
    }
    const sent = await app.get(NotificationDispatcher).flush();
    if (sent > 0) console.log(`Delivered ${sent} queued messages.`);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
