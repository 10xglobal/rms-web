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
  readonly driver: 'local' | 's3';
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

export function createObjectStore(options: StorageOptions): ObjectStore {
  return options.STORAGE_DRIVER === 's3' ? new S3ObjectStore(options) : new LocalObjectStore(options.LOCAL_STORAGE_DIR);
}
