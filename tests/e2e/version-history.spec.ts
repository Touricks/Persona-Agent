import { expect, test } from "@playwright/test";

test("user can create version history and restore a previous persona commit", async ({ page }) => {
  const workspaceId = `ws_e2e-version-${Date.now().toString(36)}`;
  await page.goto("/persona/person_test");

  await page.getByLabel("Workspace").fill(workspaceId);
  await page.getByLabel("Identity statement").fill("Initial evidence preference.");
  await page.getByLabel("Created at").fill("2026-06-27T06:10:00.000Z");
  await page.getByRole("button", { name: "Build Commit" }).click();
  await expect(page.locator("p").filter({ hasText: "Initial evidence preference." })).toBeVisible();

  await page.getByLabel("Identity statement").fill("Updated concise preference.");
  await page.getByLabel("Created at").fill("2026-06-27T06:20:00.000Z");
  await page.getByRole("button", { name: "Build Commit" }).click();
  await expect(page.locator("p").filter({ hasText: "Updated concise preference." })).toBeVisible();

  await expect(page.getByRole("row", { name: /^1 commit_/u })).toBeVisible();
  await expect(page.getByRole("row", { name: /^2 commit_/u })).toBeVisible();

  await page.getByRole("button", { name: "Restore First Version" }).click();
  await expect(page.getByRole("dialog", { name: "Restore First Version" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm Restore" }).click();
  await expect(page.getByText(/^restore commit_/u)).toBeVisible();
});
