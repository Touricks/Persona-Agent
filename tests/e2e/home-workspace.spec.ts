import { expect, test } from "@playwright/test";

test("user can set the shared workspace from the home page", async ({ page }) => {
  const workspaceId = `ws_e2e-home-${Date.now().toString(36)}`;

  await page.goto("/");
  await page.getByLabel("Workspace").fill(workspaceId);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(workspaceId)).toBeVisible();

  await page.getByRole("link", { name: "Import" }).click();
  await expect(page).toHaveURL(/\/import$/);
  await expect(page.getByLabel("Workspace")).toHaveValue(workspaceId);
});
