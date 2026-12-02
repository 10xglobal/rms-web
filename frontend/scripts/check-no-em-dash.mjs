/**
 * Fails when the em dash character appears anywhere in frontend/src.
 * Project rule (see CLAUDE.md): use commas, periods, colons or parentheses instead.
 * The character is written as an escape here so this file does not contain it.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const EM_DASH = String.fromCharCode(0x2014);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(root, "src");

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

const offences = [];
for (const file of walk(srcDir)) {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    if (line.includes(EM_DASH)) offences.push(`${relative(root, file)}:${index + 1}`);
  });
}

if (offences.length > 0) {
  console.error(
    "Em dash character found (not allowed, use commas, periods, colons or parentheses):",
  );
  for (const offence of offences) console.error(`  ${offence}`);
  process.exit(1);
}
console.log("No em dash characters found in src.");
