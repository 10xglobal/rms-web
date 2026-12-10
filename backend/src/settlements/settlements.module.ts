import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SettlementEngine } from './settlement-engine';
import { SettlementsController } from './settlements.controller';
import { SettlementsService } from './settlements.service';

/** Deposit settlements: calculate, sign, approve and complete (handover 3.10 and 4.10). */
@Module({
  imports: [BillingModule, InventoryModule],
  controllers: [SettlementsController],
  providers: [SettlementEngine, SettlementsService],
  exports: [SettlementEngine],
})
export class SettlementsModule {}
