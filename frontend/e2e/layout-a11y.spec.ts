import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

const SCREENS = ["/dashboard", "/units", "/billing/invoices", "/maintenance", "/settlements"];

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".animate-pulse")).toHaveCount(0);
}

test("login page has no accessibility violations and no sideways scroll", async ({ page }) => {
  await page.goto("/login");
  await settle(page);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("core screens pass WCAG AA checks and never scroll sideways", async ({ page }) => {
  await login(page, "admin@rms.lk");
  await page.waitForURL(/dashboard$/);
  for (const route of SCREENS) {
    await page.goto(route);
    await settle(page);
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(axe.violations.map((v) => `${route}: ${v.id}`)).toEqual([]);
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(fits, `${route} scrolls sideways`).toBe(true);
  }
});

test("404 page uses the app style and links home", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to dashboard" })).toBeVisible();
});
