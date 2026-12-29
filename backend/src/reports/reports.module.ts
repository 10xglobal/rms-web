import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { LeasesModule } from '../leases/leases.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/** Reports (handover 4.11) and the monthly statements sent by the jobs module. */
@Module({
  imports: [BillingModule, LeasesModule],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
