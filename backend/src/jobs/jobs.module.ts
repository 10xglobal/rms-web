import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { JobRunner } from './job-runner.service';
import { JobScheduler } from './job-scheduler.service';

/** Scheduled jobs (handover 5): the runner, the BullMQ schedule and `pnpm job:run`. */
@Module({
  imports: [BillingModule],
  providers: [JobRunner, JobScheduler],
  exports: [JobRunner],
})
export class JobsModule {}
