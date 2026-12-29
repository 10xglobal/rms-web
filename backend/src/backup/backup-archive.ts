import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';

/**
 * Backup archive (handover 5, `backup` job): a gzipped tar, encrypted with AES-256-GCM.
 *
 * File layout: `RMSBK1` (6 bytes), scrypt salt (16), IV (12), ciphertext, GCM tag (16). The key is
 * derived from BACKUP_ENCRYPTION_KEY with scrypt, so any long passphrase works. Plain tar inside,
 * so an archive can also be opened by hand: decrypt, then `tar -xzf`.
 */
export const MAGIC = Buffer.from('RMSBK1', 'ascii');
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MAGIC.length + SALT_BYTES + IV_BYTES;
const BLOCK = 512;

export interface TarEntry {
  /** Path inside the archive, forward slashes, at most 100 characters. */
  name: string;
  size: number;
  mtime?: Date;
  /** The entry's bytes, exactly `size` of them. */
  body: () => AsyncIterable<Buffer> | Iterable<Buffer>;
}

/** One ustar header block. */
export function tarHeader(name: string, size: number, mtime = new Date()): Buffer {
  if (Buffer.byteLength(name) > 100) throw new Error(`Archive path too long: ${name}`);
  const header = Buffer.alloc(BLOCK);
  const field = (value: string, offset: number, length: number) => header.write(value, offset, length, 'ascii');
  const octal = (value: number, length: number) => value.toString(8).padStart(length - 1, '0') + '\0';
  header.write(name, 0, 100, 'utf8');
  field(octal(0o644, 8), 100, 8);
  field(octal(0, 8), 108, 8);
  field(octal(0, 8), 116, 8);
  field(octal(size, 12), 124, 12);
  field(octal(Math.floor(mtime.getTime() / 1000), 12), 136, 12);
  field('        ', 148, 8);
  field('0', 156, 1);
  field('ustar\0', 257, 6);
  field('00', 263, 2);
  let sum = 0;
  for (const byte of header) sum += byte;
  field(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return header;
}

/** Streams a tar archive of the entries, each body checked against its declared size. */
export async function* tarStream(entries: Iterable<TarEntry> | AsyncIterable<TarEntry>): AsyncGenerator<Buffer> {
  for await (const entry of entries) {
    yield tarHeader(entry.name, entry.size, entry.mtime);
    let written = 0;
    for await (const chunk of entry.body()) {
      written += chunk.length;
      yield chunk;
    }
    if (written !== entry.size) throw new Error(`${entry.name} changed while it was archived (${written} of ${entry.size} bytes)`);
    const pad = (BLOCK - (entry.size % BLOCK)) % BLOCK;
    if (pad) yield Buffer.alloc(pad);
  }
  yield Buffer.alloc(BLOCK * 2);
}

/** Receives each entry of a tar stream: return a Writable-like sink for its bytes. */
export type EntrySink = (name: string, size: number) => { write(chunk: Buffer): void; end(): Promise<void> | void };

/** Parses a tar stream (ustar, regular files only) and hands each file's bytes to the sink. */
export class TarExtract extends Writable {
  private buffer = Buffer.alloc(0);
  private current: { remaining: number; pad: number; sink: ReturnType<EntrySink> } | null = null;
  private pending: Promise<void>[] = [];
  private ended = false;

  constructor(private readonly sink: EntrySink) {
    super();
  }

  override _write(chunk: Buffer, _encoding: BufferEncoding, done: (error?: Error | null) => void): void {
    try {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.drain();
      done();
    } catch (error) {
      done(error as Error);
    }
  }

  override _final(done: (error?: Error | null) => void): void {
    if (this.current || !this.ended) {
      done(new Error('The archive ends in the middle of a file'));
      return;
    }
    Promise.all(this.pending).then(() => done(), done);
  }

  private drain(): void {
    for (;;) {
      if (this.ended) return;
      if (this.current) {
        const { remaining } = this.current;
        if (remaining > 0) {
          if (this.buffer.length === 0) return;
          const take = this.buffer.subarray(0, Math.min(remaining, this.buffer.length));
          this.current.sink.write(Buffer.from(take));
          this.current.remaining -= take.length;
          this.buffer = this.buffer.subarray(take.length);
          if (this.current.remaining > 0) return;
        }
        if (this.buffer.length < this.current.pad) return;
        this.buffer = this.buffer.subarray(this.current.pad);
        const result = this.current.sink.end();
        if (result) this.pending.push(result);
        this.current = null;
        continue;
      }
      if (this.buffer.length < BLOCK) return;
      const header = this.buffer.subarray(0, BLOCK);
      this.buffer = this.buffer.subarray(BLOCK);
      if (header.every((b) => b === 0)) {
        this.ended = true;
        return;
      }
      const name = header.toString('utf8', 0, 100).replace(/\0.*$/s, '');
      const size = parseInt(header.toString('ascii', 124, 136).replace(/\0.*$/s, '').trim() || '0', 8);
      const type = header.toString('ascii', 156, 157);
      if (type !== '0' && type !== '\0') throw new Error(`Unsupported archive entry type "${type}" for ${name}`);
      if (name.startsWith('/') || name.split('/').includes('..')) throw new Error(`Unsafe archive path: ${name}`);
      this.current = { remaining: size, pad: (BLOCK - (size % BLOCK)) % BLOCK, sink: this.sink(name, size) };
    }
  }
}

function keyFor(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, 32);
}

/** Writes the entries as an encrypted, gzipped tar to `file`. */
export async function writeArchive(file: string, entries: Iterable<TarEntry> | AsyncIterable<TarEntry>, passphrase: string): Promise<void> {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', keyFor(passphrase, salt), iv);
  const out = createWriteStream(file);
  out.write(Buffer.concat([MAGIC, salt, iv]));
  await pipeline(Readable.from(tarStream(entries)), createGzip(), cipher, out);
  const handle = await open(file, 'a');
  try {
    await handle.write(cipher.getAuthTag());
  } finally {
    await handle.close();
  }
}

/**
 * Decrypts and unpacks an archive, giving each file to the sink. Rejects on a wrong key or a
 * tampered file (the GCM tag is checked when the stream ends, so callers should unpack to a
 * scratch place and keep the result only when this resolves).
 */
export async function readArchive(file: string, passphrase: string, sink: EntrySink): Promise<void> {
  const { size } = await stat(file);
  if (size < HEADER_BYTES + TAG_BYTES) throw new Error('Not an RMS backup: the file is too short');
  const handle = await open(file, 'r');
  const head = Buffer.alloc(HEADER_BYTES);
  const tag = Buffer.alloc(TAG_BYTES);
  try {
    await handle.read(head, 0, HEADER_BYTES, 0);
    await handle.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
  } finally {
    await handle.close();
  }
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Not an RMS backup: unknown file header');
  const salt = head.subarray(MAGIC.length, MAGIC.length + SALT_BYTES);
  const iv = head.subarray(MAGIC.length + SALT_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', keyFor(passphrase, salt), iv);
  decipher.setAuthTag(tag);
  try {
    await pipeline(createReadStream(file, { start: HEADER_BYTES, end: size - TAG_BYTES - 1 }), decipher, createGunzip(), new TarExtract(sink));
  } catch (error) {
    const message = (error as Error).message;
    if (/auth|unable to authenticate|incorrect header check|unsupported state/i.test(message)) {
      throw new Error('The backup could not be decrypted: wrong BACKUP_ENCRYPTION_KEY or a damaged file');
    }
    throw error;
  }
}
