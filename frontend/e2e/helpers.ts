import { expect, type Page } from "@playwright/test";

/** Mock mode accepts any password of 4 or more characters. Against the real backend set E2E_PASSWORD to the seed password (SEED_PASSWORD). */
export async function login(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_PASSWORD ?? "mock-password");
  await page.getByRole("button", { name: /^sign in$/i }).click();
}

export async function expectOnDashboard(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/dashboard$/);
}

/** Draws a short stroke on the visible signature canvas. */
export async function drawSignature(page: Page): Promise<void> {
  const canvas = page.locator("canvas").first();
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Signature canvas is not visible");
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 20, { steps: 8 });
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
}
