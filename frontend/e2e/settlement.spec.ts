import { expect, test } from "@playwright/test";
import { drawSignature, expectOnDashboard, login } from "./helpers";

test("manager completes a move-out settlement", async ({ page }) => {
  await login(page, "admin@rms.lk");
  await expectOnDashboard(page);
  await page.goto("/settlements");

  const row = page.getByRole("region", { name: "Moving out" }).getByRole("link", { name: /A-304/ });
  // The first click can land before the page has hydrated, so retry until the hub opens.
  await expect(async () => {
    await row.click();
    await expect(page).toHaveURL(/\/settlements\/[\w-]+$/, { timeout: 2_000 });
  }).toPass();
  await expect(page.getByRole("heading", { name: /Move-out, unit A-304/ })).toBeVisible();

  // Both parties sign the calculated settlement.
  for (const who of ["tenant", "manager"]) {
    const button = page.getByRole("button", { name: new RegExp(`Sign for ${who}`, "i") }).first();
    if (!(await button.isVisible())) continue;
    await button.click();
    const dialog = page.getByRole("dialog");
    const name = dialog.getByLabel("Full name");
    if ((await name.inputValue()) === "") await name.fill(`Test ${who}`);
    await drawSignature(page);
    await dialog.getByRole("button", { name: /confirm signature/i }).click();
    await expect(dialog).toBeHidden();
  }

  await page
    .getByRole("button", { name: /approve settlement/i })
    .first()
    .click();
  await page.getByRole("button", { name: /approve and close lease/i }).click();

  await expect(
    page.getByText(/The lease is closed and unit A-304 is vacant/i).first(),
  ).toBeVisible();
});
