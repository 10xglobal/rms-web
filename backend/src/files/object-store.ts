import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { PrismaClient } from '@prisma/client';
import type { Env } from '../config/env';

/** One stored object as a listing reports it. Keys always use forward slashes. */
export interface StoredObject {
  key: string;
  size: number;
  mtime: Date;
}

/** The storage settings, shared by the API, the seed and the backup tools. */
export type StorageOptions = Pick<
  Env,
  | 'STORAGE_DRIVER'
  | 'LOCAL_STORAGE_DIR'
  | 'S3_ENDPOINT'
  | 'S3_REGION'
  | 'S3_BUCKET'
  | 'S3_ACCESS_KEY_ID'
  | 'S3_SECRET_ACCESS_KEY'
  | 'S3_FORCE_PATH_STYLE'
>;

/**
 * Where file bytes live (handover 6.1, D12): the local disk in development, an S3 compatible
 * bucket (AWS S3 or Cloudflare R2) in production. Every caller goes through this interface, so
 * uploads, downloads, the seed, backups and restores behave the same on both.
 */
export interface ObjectStore {
  readonly driver: Env['STORAGE_DRIVER'];
  /** Where the bytes go, for logs. */
  readonly location: string;
  /** Creates the folder, or checks the bucket is reachable, so a bad setting fails at startup. */
  init(): Promise<void>;
  put(key: string, bytes: Buffer, contentType?: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  /** Streams one object, for backups of large stores. */
  stream(key: string): AsyncIterable<Buffer>;
  /** Every object under `prefix` (all of them when empty), sorted by key. */
  list(prefix?: string): Promise<StoredObject[]>;
  /** Removes every object under `prefix`. Returns how many went. */
  removePrefix(prefix: string): Promise<number>;
}

/** Keys come from FilesService or the seed. This rejects anything that could leave the store. */
export function assertKey(key: string): void {
  if (!key || key.startsWith('/') || key.includes('\\') || key.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    throw new Error(`Invalid storage key: ${key}`);
  }
}

export class LocalObjectStore implements ObjectStore {
  readonly driver = 'local' as const;
  private readonly root: string;

  constructor(dir: string) {
    this.root = resolve(dir);
  }

  get location(): string {
    return this.root;
  }

  async init(): Promise<void> {
    await mkdir(this.root, { recursive: true });
  }

  async put(key: string, bytes: Buffer): Promise<void> {
    const path = this.pathOf(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }

  get(key: string): Promise<Buffer> {
    return readFile(this.pathOf(key));
  }

  stream(key: string): AsyncIterable<Buffer> {
    return createReadStream(this.pathOf(key));
  }

  async list(prefix = ''): Promise<StoredObject[]> {
    const found: StoredObject[] = [];
    const walk = async (dir: string): Promise<void> => {
      const items = await readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const item of items) {
        const path = join(dir, item.name);
        if (item.isDirectory()) await walk(path);
        else if (item.isFile()) {
          const key = relative(this.root, path).split(sep).join('/');
          if (!key.startsWith(prefix)) continue;
          const info = await stat(path);
          found.push({ key, size: info.size, mtime: info.mtime });
        }
      }
    };
    await walk(this.root);
    return found.sort((a, b) => a.key.localeCompare(b.key));
  }

  async removePrefix(prefix: string): Promise<number> {
    const objects = await this.list(prefix);
    for (const object of objects) await rm(this.pathOf(object.key), { force: true });
    return objects.length;
  }

  private pathOf(key: string): string {
    assertKey(key);
    const path = resolve(this.root, key);
    if (!path.startsWith(this.root + sep)) throw new Error(`Invalid storage key: ${key}`);
    return path;
  }
}

export class S3ObjectStore implements ObjectStore {
  readonly driver = 's3' as const;
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(options: StorageOptions, client?: S3Client) {
    this.bucket = options.S3_BUCKET;
    this.client =
      client ??
      new S3Client({
        region: options.S3_REGION,
        endpoint: options.S3_ENDPOINT ?? undefined,
        forcePathStyle: options.S3_FORCE_PATH_STYLE,
        // Without keys the SDK falls back to its default chain (instance role, AWS_* variables).
        credentials:
          options.S3_ACCESS_KEY_ID && options.S3_SECRET_ACCESS_KEY
            ? { accessKeyId: options.S3_ACCESS_KEY_ID, secretAccessKey: options.S3_SECRET_ACCESS_KEY }
            : undefined,
      });
  }

  get location(): string {
    return `bucket ${this.bucket}`;
  }

  async init(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      const reason = error instanceof Error ? error.name || error.message : String(error);
      throw new Error(`File storage bucket "${this.bucket}" is not reachable (${reason}). Check the S3_* settings.`);
    }
  }

  async put(key: string, bytes: Buffer, contentType = 'application/octet-stream'): Promise<void> {
    assertKey(key);
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: bytes, ContentType: contentType, ContentLength: bytes.length }));
  }

  async get(key: string): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of this.stream(key)) chunks.push(chunk);
    return Buffer.concat(chunks);
  }

  async *stream(key: string): AsyncGenerator<Buffer> {
    assertKey(key);
    const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!response.Body) throw new Error(`Stored file ${key} has no body`);
    // In Node the body is a Readable, which is an async iterable of chunks.
    for await (const chunk of response.Body as AsyncIterable<Uint8Array | string>) {
      yield typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    }
  }

  async list(prefix = ''): Promise<StoredObject[]> {
    const found: StoredObject[] = [];
    let token: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix || undefined, ContinuationToken: token }),
      );
      for (const item of page.Contents ?? []) {
        if (item.Key && !item.Key.endsWith('/')) {
          found.push({ key: item.Key, size: item.Size ?? 0, mtime: item.LastModified ?? new Date(0) });
        }
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return found.sort((a, b) => a.key.localeCompare(b.key));
  }

  async removePrefix(prefix: string): Promise<number> {
    const keys = (await this.list(prefix)).map((object) => object.key);
    for (let i = 0; i < keys.length; i += 1000) {
      const batch = keys.slice(i, i + 1000);
      await this.client.send(
        new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } }),
      );
    }
    return keys.length;
  }
}

/** The part of the Prisma client the database driver needs. */
export type BlobClient = Pick<PrismaClient, 'storedBlob'>;

/**
 * Keeps the bytes in Postgres (`StoredBlob`), for hosts without a writable disk such as Vercel.
 * Fine for a demo or a small complex (photos and PDFs of a few hundred kB). A bucket is the
 * better choice once the files grow into gigabytes.
 */
export class DatabaseObjectStore implements ObjectStore {
  readonly driver = 'database' as const;
  readonly location = 'database table StoredBlob';

  constructor(private readonly db: BlobClient) {}

  async init(): Promise<void> {
    try {
      await this.db.storedBlob.findFirst({ select: { key: true } });
    } catch (error) {
      throw new Error(
        `File storage table is not reachable (${error instanceof Error ? error.message : String(error)}). Run pnpm db:deploy.`,
      );
    }
  }

  async put(key: string, bytes: Buffer, contentType?: string): Promise<void> {
    assertKey(key);
    const data = { bytes: new Uint8Array(bytes), contentType: contentType ?? null, size: bytes.length };
    await this.db.storedBlob.upsert({ where: { key }, create: { key, ...data }, update: data });
  }

  async get(key: string): Promise<Buffer> {
    assertKey(key);
    const row = await this.db.storedBlob.findUnique({ where: { key }, select: { bytes: true } });
    if (!row) throw new Error(`Stored object not found: ${key}`);
    return Buffer.from(row.bytes);
  }

  async *stream(key: string): AsyncIterable<Buffer> {
    yield await this.get(key);
  }

  async list(prefix = ''): Promise<StoredObject[]> {
    const rows = await this.db.storedBlob.findMany({
      where: prefix ? { key: { startsWith: prefix } } : undefined,
      select: { key: true, size: true, createdAt: true },
      orderBy: { key: 'asc' },
    });
    return rows.map((row) => ({ key: row.key, size: row.size, mtime: row.createdAt }));
  }

  async removePrefix(prefix: string): Promise<number> {
    const { count } = await this.db.storedBlob.deleteMany({ where: prefix ? { key: { startsWith: prefix } } : undefined });
    return count;
  }
}

/** `db` is required for STORAGE_DRIVER=database: the API passes PrismaService, the CLIs their own client. */
export function createObjectStore(options: StorageOptions, db?: BlobClient): ObjectStore {
  if (options.STORAGE_DRIVER === 's3') return new S3ObjectStore(options);
  if (options.STORAGE_DRIVER === 'database') {
    if (!db) throw new Error('STORAGE_DRIVER=database needs a database client');
    return new DatabaseObjectStore(db);
  }
  return new LocalObjectStore(options.LOCAL_STORAGE_DIR);
}
