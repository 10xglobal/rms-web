/**
 * Fails when the em dash character appears in backend source, tests, prisma files, scripts or docs.
 * Project rule (see CLAUDE.md): use commas, periods, colons or parentheses instead.
 * The character is written as an escape here so this file does not contain it.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const EM_DASH = String.fromCharCode(0x2014);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const targets = ['src', 'test', 'prisma', 'scripts', 'README.md', '.env.example', 'docker-compose.yml'];
const skipDirs = new Set(['node_modules', 'dist', 'coverage', 'storage']);
const textExt = new Set(['.ts', '.js', '.mjs', '.json', '.md', '.sql', '.prisma', '.yml', '.yaml', '.html', '.hbs', '', '.example']);

function* walk(path) {
  if (!existsSync(path)) return;
  if (statSync(path).isDirectory()) {
    for (const name of readdirSync(path)) {
      if (!skipDirs.has(name)) yield* walk(join(path, name));
    }
  } else if (textExt.has(extname(path))) {
    yield path;
  }
}

const offences = [];
for (const target of targets) {
  for (const file of walk(join(root, target))) {
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .forEach((line, index) => {
        if (line.includes(EM_DASH)) offences.push(`${relative(root, file)}:${index + 1}`);
      });
  }
}

if (offences.length > 0) {
  console.error('Em dash character found (not allowed, use commas, periods, colons or parentheses):');
  for (const offence of offences) console.error(`  ${offence}`);
  process.exit(1);
}
console.log('No em dash characters found.');
