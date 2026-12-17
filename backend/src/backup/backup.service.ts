import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { addDays, type IsoDate } from '../common/time/dates';
import type { Env } from '../config/env';
import { type TarEntry, writeArchive } from './backup-archive';

const FILE_PATTERN = /^rms-backup-(\d{4}-\d{2}-\d{2})\.tar\.gz\.enc$/;
export const backupFileName = (date: IsoDate) => `rms-backup-${date}.tar.gz.enc`;

export interface BackupManifest {
  format: 1;
  date: IsoDate;
  createdAt: string;
  database: { file: 'database.dump'; bytes: number; sha256: string };
  storage: { driver: 'local' | 's3'; files: number; bytes: number };
}

export type BackupResult = { file: string; bytes: number; databaseBytes: number; files: number; removed: number } | { skipped: string };

/**
 * Nightly encrypted backup (handover 5, `backup` at 03:00): a `pg_dump` custom format dump plus,
 * with the local storage driver, every stored file. One archive per date in BACKUP_DIR, written to
 * a temporary name and renamed when complete, older than BACKUP_RETENTION_DAYS removed. With the S3
 * driver the files stay in the bucket, which should have versioning and a lifecycle rule.
 */
@Injectable()
export class BackupService {
  private readonly logger = new Logger('Backup');

  constructor(private readonly config: ConfigService<Env, true>) {}

  async run(date: IsoDate, at: Date): Promise<BackupResult> {
    const key = this.config.get('BACKUP_ENCRYPTION_KEY', { infer: true });
    if (!key) {
      // Required in production by the env check, optional on a developer machine.
      this.logger.warn('BACKUP_ENCRYPTION_KEY is not set, no backup written');
      return { skipped: 'BACKUP_ENCRYPTION_KEY is not set' };
    }
    const dir = resolve(this.config.get('BACKUP_DIR', { infer: true }));
    await mkdir(dir, { recursive: true });
    const target = join(dir, backupFileName(date));
    const partial = `${target}.partial`;
    const dump = join(dir, `.database-${date}.dump`);
    try {
      const database = await this.dumpDatabase(dump);
      const storage = await this.storageFiles();
      const manifest: BackupManifest = {
        format: 1,
        date,
        createdAt: at.toISOString(),
        database: { file: 'database.dump', ...database },
        storage: { driver: this.config.get('STORAGE_DRIVER', { infer: true }), files: storage.length, bytes: storage.reduce((sum, f) => sum + f.size, 0) },
      };
      const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2));
      const entries: TarEntry[] = [
        { name: 'manifest.json', size: manifestBytes.length, body: () => [manifestBytes] },
        { name: 'database.dump', size: database.bytes, body: () => createReadStream(dump) },
        ...storage.map((f) => ({ name: `storage/${f.key}`, size: f.size, mtime: f.mtime, body: () => createReadStream(f.path) })),
      ];
      await writeArchive(partial, entries, key);
      await rename(partial, target);
      const removed = await this.prune(dir, date);
      const { size } = await stat(target);
      return { file: backupFileName(date), bytes: size, databaseBytes: database.bytes, files: storage.length, removed };
    } finally {
      await rm(dump, { force: true });
      await rm(partial, { force: true });
    }
  }

  /** Runs pg_dump into `file`, returning its size and SHA-256. */
  private async dumpDatabase(file: string): Promise<{ bytes: number; sha256: string }> {
    const [command, ...prefix] = this.config.get('BACKUP_PG_DUMP', { infer: true }).split(' ').filter(Boolean);
    const override: string | null = this.config.get('BACKUP_DATABASE_URL', { infer: true });
    const url: string = override ?? this.config.get('DATABASE_URL', { infer: true });
    // Prisma's ?schema= parameter is not a libpq option.
    const dbname = url.replace(/([?&])schema=[^&]*&?/, '$1').replace(/[?&]$/, '');
    const child = spawn(command, [...prefix, '--format=custom', '--no-owner', '--no-privileges', `--dbname=${dbname}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    const hash = createHash('sha256');
    let bytes = 0;
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => (stderr = (stderr + chunk.toString()).slice(-2000)));
    child.stdout.on('data', (chunk: Buffer) => {
      hash.update(chunk);
      bytes += chunk.length;
    });
    const out = createWriteStream(file);
    child.stdout.pipe(out);
    const code = await new Promise<number>((done, fail) => {
      child.on('error', (error) => fail(new Error(`Could not start ${command}: ${error.message}. Set BACKUP_PG_DUMP to the pg_dump command.`)));
      child.on('close', (exit) => done(exit ?? 1));
    });
    await new Promise<void>((done) => (out.writableFinished ? done() : out.on('finish', () => done())));
    if (code !== 0 || bytes === 0) throw new Error(`pg_dump failed (exit ${code}): ${stderr.trim() || 'no output'}`);
    return { bytes, sha256: hash.digest('hex') };
  }

  private async storageFiles(): Promise<{ key: string; path: string; size: number; mtime: Date }[]> {
    if (this.config.get('STORAGE_DRIVER', { infer: true }) !== 'local') return [];
    const root = resolve(this.config.get('LOCAL_STORAGE_DIR', { infer: true }));
    const found: { key: string; path: string; size: number; mtime: Date }[] = [];
    const walk = async (dir: string): Promise<void> => {
      const items = await readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const item of items) {
        const path = join(dir, item.name);
        if (item.isDirectory()) await walk(path);
        else if (item.isFile()) {
          const info = await stat(path);
          found.push({ key: relative(root, path).split(sep).join('/'), path, size: info.size, mtime: info.mtime });
        }
      }
    };
    await walk(root);
    return found.sort((a, b) => a.key.localeCompare(b.key));
  }

  /** Removes archives dated before the retention window. Returns how many went. */
  private async prune(dir: string, date: IsoDate): Promise<number> {
    const keepFrom = addDays(date, -this.config.get('BACKUP_RETENTION_DAYS', { infer: true }) + 1);
    let removed = 0;
    for (const name of await readdir(dir)) {
      const match = FILE_PATTERN.exec(name);
      if (match && match[1] < keepFrom) {
        await rm(join(dir, name), { force: true });
        removed++;
      }
    }
    return removed;
  }
}
