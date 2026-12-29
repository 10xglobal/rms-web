import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertKey, createObjectStore, LocalObjectStore, S3ObjectStore, type StorageOptions } from './object-store';

const OPTIONS: StorageOptions = {
  STORAGE_DRIVER: 'local',
  LOCAL_STORAGE_DIR: './storage',
  S3_ENDPOINT: null,
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'rms',
  S3_ACCESS_KEY_ID: null,
  S3_SECRET_ACCESS_KEY: null,
  S3_FORCE_PATH_STYLE: false,
};

describe('object store', () => {
  let dir: string;
  let store: LocalObjectStore;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rms-store-'));
    store = new LocalObjectStore(dir);
    await store.init();
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('puts, gets and streams bytes by key', async () => {
    await store.put('2026-12/a', Buffer.from('hello'));
    expect((await store.get('2026-12/a')).toString()).toBe('hello');
    const chunks: Buffer[] = [];
    for await (const chunk of store.stream('2026-12/a')) chunks.push(chunk);
    expect(Buffer.concat(chunks).toString()).toBe('hello');
  });

  it('lists objects with forward slash keys, sorted, filtered by prefix', async () => {
    await store.put('seed/b', Buffer.from('bb'));
    await store.put('2026-12/a', Buffer.from('a'));
    await store.put('seed/a', Buffer.from('aaa'));
    expect((await store.list()).map((o) => [o.key, o.size])).toEqual([
      ['2026-12/a', 1],
      ['seed/a', 3],
      ['seed/b', 2],
    ]);
    expect((await store.list('seed/')).map((o) => o.key)).toEqual(['seed/a', 'seed/b']);
  });

  it('removes only the objects under a prefix', async () => {
    await store.put('seed/a', Buffer.from('a'));
    await store.put('2026-12/a', Buffer.from('a'));
    await writeFile(join(dir, 'notes.txt'), 'kept');
    expect(await store.removePrefix('seed/')).toBe(1);
    expect((await store.list()).map((o) => o.key)).toEqual(['2026-12/a', 'notes.txt']);
  });

  it('rejects keys that could leave the store', async () => {
    for (const key of ['', '/etc/passwd', '../outside', 'a/../../b', 'a//b', 'a\\b', './a']) {
      expect(() => assertKey(key)).toThrow('Invalid storage key');
    }
    await expect(store.put('../escape', Buffer.from('x'))).rejects.toThrow('Invalid storage key');
    expect(() => assertKey('2026-12/9b1d4a3e-0000-4000-8000-000000000000')).not.toThrow();
  });

  it('picks the driver from the settings', () => {
    expect(createObjectStore(OPTIONS).driver).toBe('local');
    const s3 = createObjectStore({ ...OPTIONS, STORAGE_DRIVER: 's3', S3_BUCKET: 'rms-files' });
    expect(s3).toBeInstanceOf(S3ObjectStore);
    expect(s3.location).toBe('bucket rms-files');
  });
});
