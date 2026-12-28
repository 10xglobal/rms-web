import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { createObjectStore, type ObjectStore, type StorageOptions, type StoredObject } from './object-store';

/**
 * Where file bytes live (handover 6.1, D12). `STORAGE_DRIVER=local` keeps them under
 * LOCAL_STORAGE_DIR, `s3` keeps them in an S3 compatible bucket (AWS S3 or Cloudflare R2),
 * `database` keeps them in Postgres (Vercel, which has no writable disk).
 * The bucket is checked at startup, so a wrong setting stops the API instead of failing uploads.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger('Storage');
  private readonly store: ObjectStore;

  constructor(config: ConfigService<Env, true>, prisma: PrismaService) {
    const get = <K extends keyof StorageOptions>(key: K): StorageOptions[K] => config.get(key, { infer: true });
    this.store = createObjectStore({
      STORAGE_DRIVER: get('STORAGE_DRIVER'),
      LOCAL_STORAGE_DIR: get('LOCAL_STORAGE_DIR'),
      S3_ENDPOINT: get('S3_ENDPOINT'),
      S3_REGION: get('S3_REGION'),
      S3_BUCKET: get('S3_BUCKET'),
      S3_ACCESS_KEY_ID: get('S3_ACCESS_KEY_ID'),
      S3_SECRET_ACCESS_KEY: get('S3_SECRET_ACCESS_KEY'),
      S3_FORCE_PATH_STYLE: get('S3_FORCE_PATH_STYLE'),
    }, prisma);
  }

  get driver(): ObjectStore['driver'] {
    return this.store.driver;
  }

  async onModuleInit(): Promise<void> {
    await this.store.init();
    this.logger.log(`File storage: ${this.store.driver}, ${this.store.location}`);
  }

  put(key: string, bytes: Buffer, contentType?: string): Promise<void> {
    return this.store.put(key, bytes, contentType);
  }

  get(key: string): Promise<Buffer> {
    return this.store.get(key);
  }

  stream(key: string): AsyncIterable<Buffer> {
    return this.store.stream(key);
  }

  list(prefix?: string): Promise<StoredObject[]> {
    return this.store.list(prefix);
  }
}
