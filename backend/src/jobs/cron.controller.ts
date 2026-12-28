import { Controller, Get, Headers, HttpCode, Logger, Param, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Public } from '../common/auth/decorators';
import { Errors } from '../common/errors/api-error';
import { ClockService } from '../common/time/clock.service';
import { dayOfMonth, type IsoDate, isIsoDate } from '../common/time/dates';
import type { Env } from '../config/env';
import { NotificationDispatcher } from '../notifications/dispatcher.service';
import { type JobName, type JobResult, JobRunner } from './job-runner.service';

/**
 * The two daily batches Vercel Cron calls (docs/deploy-vercel.md). The free plan runs a cron at
 * most once a day, somewhere inside the scheduled hour, so the jobs that depend on each other run
 * in order inside one request instead of as separate crons. The backup job is left out: Vercel has
 * no pg_dump, the database host keeps the backups.
 */
export const CRON_BATCHES = {
  // 19:00 UTC, 00:30 to 01:29 in Colombo. Same order as the server schedule.
  nightly: ['sync-statuses', 'generate-invoices', 'accrue-penalties', 'rent-revision'],
  // 03:00 UTC, 08:30 to 09:29 in Colombo.
  morning: ['lease-expiry-alerts', 'payment-reminders'],
} as const satisfies Record<string, readonly JobName[]>;
/** Monthly jobs, added to the nightly batch on the 1st like their server crons. */
const FIRST_OF_MONTH: readonly JobName[] = ['recurring-expenses', 'monthly-statements'];

export type CronBatch = keyof typeof CRON_BATCHES;

export function jobsFor(batch: CronBatch, date: IsoDate): JobName[] {
  const jobs: JobName[] = [...CRON_BATCHES[batch]];
  if (batch === 'nightly' && dayOfMonth(date) === 1) jobs.push(...FIRST_OF_MONTH);
  return jobs;
}

interface BatchOutcome {
  batch: CronBatch;
  date: IsoDate;
  results: JobResult[];
  failed: { name: JobName; error: string }[];
  /** Queued messages delivered (or retried) after the jobs. */
  messages: number;
}

@ApiExcludeController()
@SkipThrottle({ api: true, auth: true })
@Controller('cron')
export class CronController {
  private readonly logger = new Logger('Cron');

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly runner: JobRunner,
    private readonly dispatcher: NotificationDispatcher,
    private readonly clock: ClockService,
  ) {}

  /** `?date=YYYY-MM-DD` replays a missed day, as `pnpm job:run` does on a server. */
  @Public()
  @Get(':batch')
  @HttpCode(200)
  async run(
    @Param('batch') batch: string,
    @Headers('authorization') authorization: string | undefined,
    @Query('date') date: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<BatchOutcome> {
    this.authorize(authorization);
    if (batch !== 'nightly' && batch !== 'morning') throw Errors.notFound('Cron batch');
    if (date !== undefined && !isIsoDate(date)) throw Errors.invalid('date must be YYYY-MM-DD', { date: ['Use YYYY-MM-DD'] });
    const day = date ?? this.clock.today();

    const outcome: BatchOutcome = { batch, date: day, results: [], failed: [], messages: 0 };
    for (const name of jobsFor(batch, day)) {
      try {
        outcome.results.push(await this.runner.run(name, day));
      } catch (error) {
        // The runner already marked the JobRun FAILED. Later jobs still run, as on the server.
        outcome.failed.push({ name, error: error instanceof Error ? error.message : String(error) });
      }
    }
    // Sends what the jobs queued and retries earlier failures (the server does this every minute).
    outcome.messages = await this.dispatcher.flush();
    if (outcome.failed.length) {
      this.logger.error(`${batch} ${day}: ${outcome.failed.map((f) => `${f.name}: ${f.error}`).join('; ')}`);
      res.status(500);
    }
    return outcome;
  }

  /** Vercel sends `Authorization: Bearer <CRON_SECRET>`. Without a secret the endpoints are closed. */
  private authorize(header: string | undefined): void {
    const secret = this.config.get('CRON_SECRET', { infer: true });
    const given = header?.startsWith('Bearer ') ? header.slice(7) : '';
    const digest = (value: string) => createHash('sha256').update(value).digest();
    if (!secret || !given || !timingSafeEqual(digest(given), digest(secret))) throw Errors.unauthenticated();
  }
}
