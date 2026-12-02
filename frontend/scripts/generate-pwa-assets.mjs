/**
 * Renders the PWA icons and iOS splash images into public/.
 * Run with: node scripts/generate-pwa-assets.mjs
 * The mark matches the placeholder logo (amber tile, building glyph) on the navy brand colour.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// Read the primary navy from the one place it is defined, src/lib/theme.ts.
const NAVY = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "src", "lib", "theme.ts"),
  "utf8",
).match(/NAVY\s*=\s*"(#[0-9a-fA-F]{6})"/)?.[1];
if (!NAVY) throw new Error("NAVY not found in src/lib/theme.ts");
const NAVY_DARK = "#0b2038";
const AMBER = "#f5a623";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const iconsDir = join(publicDir, "icons");
const splashDir = join(publicDir, "splash");
mkdirSync(iconsDir, { recursive: true });
mkdirSync(splashDir, { recursive: true });

// Lucide "building-2" glyph, drawn on a 24 unit grid.
const GLYPH = `
  <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/>
  <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/>
  <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/>
  <path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>`;

/** The amber tile with the glyph, centred and sized as a fraction of the canvas. */
function mark(canvas, fraction) {
  const tile = canvas * fraction;
  const offset = (canvas - tile) / 2;
  const glyphSize = tile * 0.58;
  const glyphOffset = offset + (tile - glyphSize) / 2;
  const scale = glyphSize / 24;
  return `
    <rect x="${offset}" y="${offset}" width="${tile}" height="${tile}" rx="${tile * 0.24}" fill="${AMBER}"/>
    <g transform="translate(${glyphOffset} ${glyphOffset}) scale(${scale})" fill="none" stroke="${NAVY_DARK}"
       stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${GLYPH}</g>`;
}

function iconSvg(size) {
  // The mark stays inside the central 60% so the maskable crop never clips it.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" fill="${NAVY}"/>${mark(size, 0.56)}</svg>`;
}

function splashSvg(width, height) {
  const side = Math.min(width, height);
  const tile = side * 0.26;
  const x = (width - tile) / 2;
  const y = (height - tile) / 2 - tile * 0.35;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" fill="${NAVY}"/>
    <g transform="translate(${x} ${y})">${mark(tile, 1)}</g>
    <text x="${width / 2}" y="${y + tile + side * 0.1}" text-anchor="middle" fill="#ffffff"
      font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="${side * 0.07}">RMS</text>
    <text x="${width / 2}" y="${y + tile + side * 0.16}" text-anchor="middle" fill="#9db4cf"
      font-family="Arial, Helvetica, sans-serif" font-size="${side * 0.032}">Rental Management System</text>
  </svg>`;
}

async function png(svg, file) {
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(file);
  console.log("wrote", file);
}

for (const size of [192, 512]) {
  await png(iconSvg(size), join(iconsDir, `icon-${size}.png`));
}
await png(iconSvg(512), join(iconsDir, "maskable-512.png"));
await png(iconSvg(180), join(iconsDir, "apple-touch-icon.png"));

// Portrait iOS device sizes in physical pixels. The names are used by the metadata media queries.
const SPLASH_SIZES = [
  { width: 750, height: 1334, ratio: 2, css: [375, 667] },
  { width: 828, height: 1792, ratio: 2, css: [414, 896] },
  { width: 1170, height: 2532, ratio: 3, css: [390, 844] },
  { width: 1179, height: 2556, ratio: 3, css: [393, 852] },
  { width: 1290, height: 2796, ratio: 3, css: [430, 932] },
];
for (const s of SPLASH_SIZES) {
  await png(splashSvg(s.width, s.height), join(splashDir, `${s.width}x${s.height}.png`));
}
