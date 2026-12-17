import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit/audit.service';
import { DocumentSequenceService } from './sequences/document-sequence.service';
import { ClockService } from './time/clock.service';

/** Cross cutting services every module may inject. */
@Global()
@Module({
  providers: [ClockService, AuditService, DocumentSequenceService],
  exports: [ClockService, AuditService, DocumentSequenceService],
})
export class CommonModule {}
