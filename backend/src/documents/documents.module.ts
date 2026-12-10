import { Global, Module } from '@nestjs/common';
import { DocumentsService } from './documents.service';

/** Generated documents with the property letterhead. Global, every area prints PDFs. */
@Global()
@Module({
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
