import { Module } from '@nestjs/common';
import { LeasesController } from './leases.controller';
import { LeasesService } from './leases.service';

/** Leases and their agreement versions (handover 3.5, 4.6). Balance, ledger and revisions join in slices 3 and 4. */
@Module({
  controllers: [LeasesController],
  providers: [LeasesService],
  exports: [LeasesService],
})
export class LeasesModule {}
