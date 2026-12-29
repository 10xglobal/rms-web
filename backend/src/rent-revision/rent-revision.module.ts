import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { LeaseRentRevisionsController, RentRevisionsController } from './rent-revisions.controller';
import { RentRevisionsService } from './rent-revisions.service';

/** Rent revisions (handover 3.5 and 4.2). The yearly job lives in the jobs module. */
@Module({
  imports: [BillingModule],
  controllers: [RentRevisionsController, LeaseRentRevisionsController],
  providers: [RentRevisionsService],
})
export class RentRevisionModule {}
