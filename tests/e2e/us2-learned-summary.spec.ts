import { expect, test } from "@playwright/test";

test("standard user reviews learned pattern summary and disables a card", async ({ page }) => {
  await page.goto("/workspaces/new");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByRole("button", { name: "Normalize timeline" }).click();
  await page.getByRole("button", { exact: true, name: "Next" }).click();

  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "ideal_role" }).click();
  await page.getByRole("combobox").nth(1).click();
  await page.getByRole("option", { name: "user" }).click();
  await page.getByRole("button", { name: "Confirm binding" }).click();

  await expect(page.getByRole("heading", { name: "Learned pattern summary" })).toBeVisible();
  await expect(page.getByText("Prioritizes evidence before advice")).toBeVisible();

  await page.getByRole("button", { name: "View evidence" }).click();
  await expect(page.getByRole("heading", { name: "Evidence" })).toBeVisible();
  await expect(page.getByRole("dialog").getByText("先看证据，再给建议。")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Disable" }).click();
  await expect(page.getByText("0 usable", { exact: true })).toBeVisible();
  await expect(page.getByText("1 disabled", { exact: true })).toBeVisible();
  await expect(page.getByText("Prioritizes evidence before advice")).toHaveCount(0);
});
