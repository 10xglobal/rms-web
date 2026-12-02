import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { NAVY } from "../theme";

const root = join(__dirname, "..", "..", "..");
const read = (file: string) => readFileSync(join(root, file), "utf8");

describe("primary navy has one source", () => {
  it("is #0F2A4A", () => {
    expect(NAVY).toBe("#0F2A4A");
  });

  it("matches the Tailwind navy and primary tokens", () => {
    const css = read("src/app/globals.css");
    expect(css.toLowerCase()).toContain(`--navy-800: ${NAVY.toLowerCase()};`);
    expect(css).toMatch(/--primary:\s*var\(--navy-800\);/);
    expect(css).toMatch(/--sidebar:\s*var\(--navy-800\);/);
  });

  it("is used by the manifest and the viewport", () => {
    const m = manifest();
    expect(m.theme_color).toBe(NAVY);
    expect(m.background_color).toBe(NAVY);
    expect(read("src/app/layout.tsx")).toMatch(/themeColor:\s*NAVY/);
  });

  it("matches the static offline page", () => {
    const html = read("public/offline.html").toLowerCase();
    expect(html).toContain(`content="${NAVY.toLowerCase()}"`);
    expect(html).toContain(`background: ${NAVY.toLowerCase()}`);
  });

  it("has no other hard coded copy of the navy in app code", () => {
    for (const file of [
      "src/components/common/signature-pad.tsx",
      "src/mocks/seed/media.ts",
      "src/app/manifest.ts",
      "src/app/layout.tsx",
    ]) {
      expect(read(file).toLowerCase()).not.toContain(NAVY.toLowerCase());
    }
  });
});
