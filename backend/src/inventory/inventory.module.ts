import { Module } from '@nestjs/common';
import { InspectionsService } from './inspections.service';
import { InspectionsController, InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { SignaturesService } from './signatures.service';

/** Unit inventory, move-in and move-out inspections and drawn signatures (handover 4.9). */
@Module({
  controllers: [InventoryController, InspectionsController],
  providers: [InventoryService, InspectionsService, SignaturesService],
  exports: [SignaturesService],
})
export class InventoryModule {}
