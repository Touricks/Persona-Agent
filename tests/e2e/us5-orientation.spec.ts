import { expect, test } from "@playwright/test";

test("user adds orientation assumptions without turning them into evidence facts", async ({ page }) => {
  await page.goto("/workspaces/new");

  await page.getByLabel("Self orientation assumption").fill("INTJ");
  await page.getByLabel("Target orientation assumption").fill("OCEAN high openness");
  await page.getByLabel("Learning direction notes").fill("Use this only as a weak hypothesis.");

  await expect(page.getByText("Orientation is a user-provided assumption, not evidence.")).toBeVisible();
  await page.getByRole("button", { name: "Create workspace" }).click();

  await expect(page).toHaveURL(/\/workspaces\/ws_/);
  await page.getByRole("button", { name: "Normalize timeline" }).click();
  await page.getByRole("button", { exact: true, name: "Next" }).click();
  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "ideal_role" }).click();
  await page.getByRole("combobox").nth(1).click();
  await page.getByRole("option", { name: "user" }).click();
  await page.getByRole("button", { name: "Confirm binding" }).click();

  await expect(page.getByText("Orientation assumptions remain weaker than reviewed source evidence.")).toBeVisible();
});
