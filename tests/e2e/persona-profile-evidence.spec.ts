import { expect, test } from "@playwright/test";

test("user can build a persona document and inspect evidence refs", async ({ page }) => {
  const workspaceId = `ws_e2e-profile-${Date.now().toString(36)}`;
  await page.goto("/persona/person_test");

  await expect(page.getByRole("heading", { level: 1, name: "Persona Profile" })).toBeVisible();
  await page.getByLabel("Workspace").fill(workspaceId);
  await page.getByLabel("Identity statement").fill("Prefers source-linked summaries.");
  await page.getByLabel("Quote").fill("source-linked summaries");
  await page.getByRole("button", { name: "Build Commit" }).click();
  await expect(page.getByText(/^commit commit_/u)).toBeVisible();

  await page.getByRole("button", { name: "Build Persona Document" }).click();
  await expect(page.locator("p").filter({ hasText: "Prefers source-linked summaries." })).toBeVisible();

  await page.getByRole("button", { name: "Open Evidence" }).click();
  await expect(page.getByRole("dialog").getByRole("cell", { name: "evref_profile" })).toBeVisible();
  await expect(page.getByRole("dialog").getByText("0-32")).toBeVisible();
  await expect(page.getByRole("dialog").getByText("source-linked summaries")).toBeVisible();
});
