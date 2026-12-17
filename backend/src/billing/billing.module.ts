import { Module } from '@nestjs/common';
import { BillingEngine } from './billing-engine';
import {
  InvoicesController,
  LeaseAccountsController,
  PaymentsController,
  PenaltiesController,
  ReceiptsController,
} from './billing.controller';
import { InvoicesService } from './invoices.service';
import { LeaseAccountsService } from './lease-accounts.service';
import { PaymentsService } from './payments.service';
import { PenaltiesService } from './penalties.service';

/**
 * Invoices, payments, receipts, penalties and the lease money views (handover 3.6 and 4.1 to 4.5).
 * BillingEngine is exported for the jobs, maintenance and settlements.
 */
@Module({
  controllers: [InvoicesController, PaymentsController, ReceiptsController, PenaltiesController, LeaseAccountsController],
  providers: [BillingEngine, InvoicesService, PaymentsService, PenaltiesService, LeaseAccountsService],
  exports: [BillingEngine],
})
export class BillingModule {}
