/**
 * The API contract lives in frontend/src/lib/api/types.ts (owned by the frontend). The backend
 * keeps a byte for byte copy in src/contract/types.ts so it builds on its own (Docker context,
 * tsc rootDir) while still compiling against the exact contract.
 *
 *   node scripts/sync-contract.mjs          copy the frontend file over the backend copy
 *   node scripts/sync-contract.mjs --check  exit 1 when the copy has drifted (CI)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, '..', 'frontend', 'src', 'lib', 'api', 'types.ts');
const target = join(root, 'src', 'contract', 'types.ts');
const header = '// Copy of frontend/src/lib/api/types.ts. Do not edit here: run `pnpm contract:sync`.\n';

if (!existsSync(source)) {
  console.error(`Contract source not found: ${source}`);
  process.exit(1);
}
const expected = header + readFileSync(source, 'utf8').replace(/\r\n/g, '\n');

if (process.argv.includes('--check')) {
  const actual = existsSync(target) ? readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : '';
  if (actual !== expected) {
    console.error('src/contract/types.ts is out of date with the frontend contract. Run: pnpm contract:sync');
    process.exit(1);
  }
  console.log('Contract copy is in sync.');
} else {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, expected);
  console.log('Contract copied to src/contract/types.ts');
}
