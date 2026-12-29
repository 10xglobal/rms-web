/**
 * Opens a nightly backup (handover 5, quarterly restore test):
 *
 *   pnpm backup:restore <file> --verify      decrypt, check every checksum, keep nothing
 *   pnpm backup:restore <file> [--out=dir]   unpack to dir (default ./restore/<date>)
 *   add --to-storage                         also upload the files into the configured store
 *                                            (STORAGE_DRIVER: the local folder or the S3 bucket)
 *
 * BACKUP_ENCRYPTION_KEY comes from the environment (.env). Unpacking never touches the database:
 * it prints the pg_restore command to run against an empty database, and where the files went.
 */
import 'dotenv/config';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { storageOptions } from '../config/env';
import { createObjectStore, LocalObjectStore } from '../files/object-store';
import { readArchive } from './backup-archive';
import type { BackupManifest } from './backup.service';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--'));
  const verify = args.includes('--verify');
  const key = process.env.BACKUP_ENCRYPTION_KEY;
  const toStorage = args.includes('--to-storage');
  if (!file) throw new Error('Usage: pnpm backup:restore <file> [--verify] [--out=dir] [--to-storage]');
  if (!key) throw new Error('Set BACKUP_ENCRYPTION_KEY to the key the backup was made with');

  const date = /(\d{4}-\d{2}-\d{2})/.exec(basename(file))?.[1] ?? 'backup';
  const out = resolve(args.find((a) => a.startsWith('--out='))?.slice('--out='.length) ?? join('restore', date));
  const scratch = `${out}.partial`;
  await rm(scratch, { recursive: true, force: true });

  const hashes = new Map<string, string>();
  let files = 0;
  let bytes = 0;
  await readArchive(resolve(file), key, (name, size) => {
    const path = join(scratch, ...name.split('/'));
    const hash = createHash('sha256');
    let stream: ReturnType<typeof createWriteStream> | null = null;
    const early: Buffer[] = [];
    // Chunks that arrive before the folder exists wait here, later ones go straight to disk.
    const ready = mkdir(dirname(path), { recursive: true }).then(() => {
      stream = createWriteStream(path);
      for (const chunk of early.splice(0)) stream.write(chunk);
      return stream;
    });
    if (name.startsWith('storage/')) {
      files++;
      bytes += size;
    }
    return {
      write(chunk) {
        hash.update(chunk);
        if (stream) stream.write(chunk);
        else early.push(chunk);
      },
      async end() {
        const target = await ready;
        await new Promise<void>((done, fail) => target.end((error?: Error | null) => (error ? fail(error) : done())));
        hashes.set(name, hash.digest('hex'));
      },
    };
  });

  const manifest = JSON.parse(await readFile(join(scratch, 'manifest.json'), 'utf8')) as BackupManifest;
  const dump = await stat(join(scratch, 'database.dump'));
  const problems: string[] = [];
  if (hashes.get('database.dump') !== manifest.database.sha256) problems.push('database.dump checksum differs from the manifest');
  if (dump.size !== manifest.database.bytes) problems.push('database.dump size differs from the manifest');
  if (files !== manifest.storage.files || bytes !== manifest.storage.bytes) problems.push(`stored files: ${files} (${bytes} bytes), manifest says ${manifest.storage.files} (${manifest.storage.bytes} bytes)`);
  if (problems.length) {
    await rm(scratch, { recursive: true, force: true });
    throw new Error(`Backup ${basename(file)} is not consistent: ${problems.join('; ')}`);
  }

  const summary = `${basename(file)}: database ${manifest.database.bytes} bytes, ${files} stored files, made ${manifest.createdAt}`;
  if (verify) {
    await rm(scratch, { recursive: true, force: true });
    console.log(`OK ${summary}`);
    return;
  }
  await rm(out, { recursive: true, force: true });
  await rename(scratch, out);
  console.log(`Unpacked ${summary}`);
  console.log(`  Database: pg_restore --clean --if-exists --no-owner --dbname=<empty database url> "${join(out, 'database.dump')}"`);
  if (!toStorage) {
    console.log(`  Files:    rerun with --to-storage to upload "${join(out, 'storage')}" into the configured store`);
    return;
  }
  const options = storageOptions(process.env);
  const db = options.STORAGE_DRIVER === 'database' ? new PrismaClient() : undefined;
  const store = createObjectStore(options, db);
  await store.init();
  const unpacked = new LocalObjectStore(join(out, 'storage'));
  let uploaded = 0;
  for (const object of await unpacked.list()) {
    await store.put(object.key, await unpacked.get(object.key));
    uploaded++;
  }
  console.log(`  Files:    uploaded ${uploaded} files to ${store.driver} storage (${store.location})`);
  await db?.$disconnect();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
