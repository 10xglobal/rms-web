import { expect, test } from "@playwright/test";
import { expectOnDashboard, login } from "./helpers";

test("admin signs in and sees the dashboard", async ({ page }) => {
  await login(page, "admin@rms.lk");
  await expectOnDashboard(page);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.getByRole("main")).toContainText(/occupancy/i);
});

test("tenant signs in and lands on the tenant home", async ({ page }) => {
  await login(page, "tenant@rms.lk");
  await expectOnDashboard(page);
  await expect(
    page.getByRole("heading", { name: /good (morning|afternoon|evening), dilani/i }),
  ).toBeVisible();
  await expect(page.getByText("Balance due")).toBeVisible();
});

test("admin records a payment", async ({ page }) => {
  await login(page, "admin@rms.lk");
  await expectOnDashboard(page);
  await page.goto("/billing/payments?new=1");

  await expect(page.getByRole("heading", { name: "Who is paying?" })).toBeVisible();
  await page
    .getByRole("button", { name: /Unit .*rent/ })
    .first()
    .click();

  await page.getByLabel("Amount").fill("1000");
  await page.getByRole("button", { name: /^(next|review)/i }).click();
  await page.getByRole("button", { name: /^Record Rs\. 1,000\.00$/ }).click();

  await expect(page.getByText("Payment recorded").first()).toBeVisible();
});
