/**
 * Brand colour constants for places that cannot read a CSS variable (the web manifest, the
 * viewport theme colour, canvas drawing, generated icons and SVG).
 *
 * NAVY is the single primary navy. The Tailwind token `--navy-800` in src/app/globals.css must
 * hold the same value, and src/lib/__tests__/theme.test.ts fails if any copy drifts.
 * Change the navy here first, then follow the test failures.
 */
export const NAVY = "#0F2A4A";
