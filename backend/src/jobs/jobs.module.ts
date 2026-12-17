import { Module } from '@nestjs/common';
import { BackupService } from '../backup/backup.service';
import { BillingModule } from '../billing/billing.module';
import { ReportsModule } from '../reports/reports.module';
import { JobRunner } from './job-runner.service';
import { JobScheduler } from './job-scheduler.service';

/** Scheduled jobs (handover 5): the runner, the BullMQ schedule and `pnpm job:run`. */
@Module({
  imports: [BillingModule, ReportsModule],
  providers: [JobRunner, JobScheduler, BackupService],
  exports: [JobRunner],
})
export class JobsModule {}
