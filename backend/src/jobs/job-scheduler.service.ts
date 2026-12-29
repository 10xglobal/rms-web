import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Job, Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { APP_TIMEZONE } from '../common/time/dates';
import { ClockService } from '../common/time/clock.service';
import type { Env } from '../config/env';
import { NotificationDispatcher } from '../notifications/dispatcher.service';
import { MailService } from '../notifications/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { isJobName, JOB_NAMES, JobRunner, JOBS } from './job-runner.service';

const QUEUE = 'scheduled';
/** Delivers queued messages and retries failed sends (handover 7.1). */
const DISPATCH = 'notifications-dispatch';
const ATTEMPTS = 5;

/**
 * BullMQ repeatable jobs on Redis (handover 5), every cron in Asia/Colombo. Job schedulers are
 * upserted at boot, so several API instances share one schedule and each run happens once. Off
 * when JOBS_ENABLED is false (tests, CLI).
 */
@Injectable()
export class JobScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Scheduler');
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private readonly connections: Redis[] = [];

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly runner: JobRunner,
    private readonly dispatcher: NotificationDispatcher,
    private readonly mail: MailService,
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get('JOBS_ENABLED', { infer: true })) return;
    const url = this.config.get('REDIS_URL', { infer: true });
    // BullMQ needs its own connections with unlimited retries per request.
    const connection = () => {
      const redis = new Redis(url, { maxRetriesPerRequest: null });
      redis.on('error', (error) => this.logger.warn(`Redis: ${error.message}`));
      this.connections.push(redis);
      return redis;
    };
    this.queue = new Queue(QUEUE, { connection: connection() });
    this.queue.on('error', (error) => this.logger.warn(`Queue: ${error.message}`));
    try {
      for (const name of JOB_NAMES) {
        await this.queue.upsertJobScheduler(
          name,
          { pattern: JOBS[name].cron, tz: APP_TIMEZONE },
          { name, opts: { attempts: ATTEMPTS, backoff: { type: 'exponential', delay: 60_000 }, removeOnComplete: 100, removeOnFail: 500 } },
        );
      }
      await this.queue.upsertJobScheduler(DISPATCH, { every: 60_000 }, { name: DISPATCH, opts: { removeOnComplete: true, removeOnFail: 50 } });
    } catch (error) {
      this.logger.error(`Could not register the job schedule: ${error instanceof Error ? error.message : String(error)}`);
    }
    this.worker = new Worker(QUEUE, (job) => this.process(job), { connection: connection(), concurrency: 1 });
    this.worker.on('error', (error) => this.logger.warn(`Worker: ${error.message}`));
    this.worker.on('failed', (job, error) => {
      if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) void this.alert(job.name, error);
    });
    this.logger.log(`Scheduled ${JOB_NAMES.length} jobs (${APP_TIMEZONE}) plus message dispatch every minute`);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close().catch(() => undefined);
    await this.queue?.close().catch(() => undefined);
    for (const redis of this.connections) redis.disconnect();
  }

  private async process(job: Job): Promise<unknown> {
    if (job.name === DISPATCH) return { processed: await this.dispatcher.flush() };
    if (!isJobName(job.name)) throw new Error(`Unknown job ${job.name}`);
    return this.runner.run(job.name, this.clock.today());
  }

  /** A job that exhausted its retries emails every super admin (handover 5). */
  private async alert(name: string, error: Error): Promise<void> {
    try {
      const admins = await this.prisma.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { email: true } });
      const date = this.clock.today();
      for (const admin of admins) {
        await this.mail.send(
          admin.email,
          `Scheduled job failed: ${name}`,
          `The ${name} job for ${date} failed after ${ATTEMPTS} attempts.\n\nError: ${error.message}\n\nRun it again with: pnpm job:run ${name} --date=${date}`,
        );
      }
    } catch (alertError) {
      this.logger.error(`Could not send the failure alert for ${name}: ${String(alertError)}`);
    }
  }
}
