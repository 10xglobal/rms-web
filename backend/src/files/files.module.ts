import { Global, Module } from '@nestjs/common';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';
import { StorageService } from './storage.service';

/** Stored files: local disk in development, signed URLs, the public GET /files/{id}. */
@Global()
@Module({
  controllers: [FilesController],
  providers: [StorageService, FilesService],
  exports: [FilesService, StorageService],
})
export class FilesModule {}
