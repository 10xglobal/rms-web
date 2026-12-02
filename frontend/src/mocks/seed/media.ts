/** Tiny generated images so seed photos and signatures render without any asset files. */

import { NAVY } from "@/lib/theme";

function svgUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Grey placeholder "photo" with a caption. */
export function photoDataUrl(caption: string): string {
  return svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">` +
      `<rect width="320" height="240" fill="#dfe6f1"/><rect x="20" y="20" width="280" height="200" rx="12" fill="#c9d4e6"/>` +
      `<circle cx="110" cy="95" r="22" fill="#9db4cf"/><path d="M40 200l80-70 60 50 50-40 50 60z" fill="#9db4cf"/>` +
      `<text x="160" y="228" font-family="sans-serif" font-size="14" text-anchor="middle" fill="${NAVY}">${escapeXml(caption)}</text></svg>`,
  );
}

/** A looping scribble that looks like a handwritten signature, stable per name. */
export function signatureDataUrl(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const points: string[] = [];
  for (let i = 0; i < 7; i++) {
    const x = 12 + i * 24;
    const y = 30 + ((hash >> (i * 3)) % 30);
    points.push(`${x},${y}`);
  }
  const path = `M8,52 C${points.join(" S")} S188,40 196,48`;
  return svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80" viewBox="0 0 200 80">` +
      `<path d="${path}" fill="none" stroke="${NAVY}" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  );
}

function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
