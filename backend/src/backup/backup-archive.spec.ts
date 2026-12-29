import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { readArchive, TarExtract, tarHeader, writeArchive } from './backup-archive';

const KEY = 'a long random passphrase for the backup tests 0123456789';

async function unpack(file: string, key: string): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();
  await readArchive(file, key, (name) => {
    const parts: Buffer[] = [];
    return { write: (chunk) => parts.push(chunk), end: () => void files.set(name, Buffer.concat(parts)) };
  });
  return files;
}

describe('backup archive', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rms-backup-test-'));
  const big = Buffer.alloc(70_000, 7);
  big.write('start');

  it('round trips files of any size through gzip, tar and AES-256-GCM', async () => {
    const file = join(dir, 'ok.enc');
    await writeArchive(
      file,
      [
        { name: 'manifest.json', size: 2, body: () => [Buffer.from('{}')] },
        { name: 'database.dump', size: big.length, body: () => [big.subarray(0, 1000), big.subarray(1000)] },
        { name: 'storage/2026-12/empty', size: 0, body: () => [] },
      ],
      KEY,
    );
    const raw = readFileSync(file);
    expect(raw.subarray(0, 6).toString()).toBe('RMSBK1');
    expect(raw.includes(Buffer.from('start'))).toBe(false);
    const files = await unpack(file, KEY);
    expect([...files.keys()]).toEqual(['manifest.json', 'database.dump', 'storage/2026-12/empty']);
    expect(files.get('database.dump')!.equals(big)).toBe(true);
    expect(files.get('storage/2026-12/empty')!.length).toBe(0);
  });

  it('refuses a wrong key and a tampered file', async () => {
    const file = join(dir, 'ok.enc');
    await expect(unpack(file, 'not the key')).rejects.toThrow(/could not be decrypted/);
    const tampered = join(dir, 'tampered.enc');
    const raw = readFileSync(file);
    raw[200] ^= 0xff;
    writeFileSync(tampered, raw);
    await expect(unpack(tampered, KEY)).rejects.toThrow();
    writeFileSync(join(dir, 'junk.enc'), Buffer.alloc(100, 1));
    await expect(unpack(join(dir, 'junk.enc'), KEY)).rejects.toThrow(/Not an RMS backup/);
  });

  it('rejects a body that does not match its declared size', async () => {
    await expect(writeArchive(join(dir, 'short.enc'), [{ name: 'a', size: 5, body: () => [Buffer.from('abc')] }], KEY)).rejects.toThrow(/changed while it was archived/);
  });

  it('never extracts outside the target folder', async () => {
    const evil = Buffer.concat([tarHeader('../etc/passwd', 1), Buffer.alloc(512), Buffer.alloc(1024)]);
    await expect(pipeline(Readable.from([evil]), new TarExtract(() => ({ write: () => undefined, end: () => undefined })))).rejects.toThrow(/Unsafe archive path/);
  });
});
