import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { MaintenanceController, MaintenanceStaffController } from './maintenance.controller';
import { MaintenanceEngine } from './maintenance-engine';
import { MaintenanceService } from './maintenance.service';

/** Maintenance jobs, cost lines, photos and job invoicing (handover 3.7 and 4.7). */
@Module({
  imports: [BillingModule],
  controllers: [MaintenanceController, MaintenanceStaffController],
  providers: [MaintenanceEngine, MaintenanceService],
  exports: [MaintenanceEngine],
})
export class MaintenanceModule {}
