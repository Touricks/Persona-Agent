import { expect, test } from "@playwright/test";

test("test audit surface edits, disables, defers, and re-enables cards", async ({ page }) => {
  await page.goto("/test/workspaces/ws_demo");
  await expect(page.getByRole("heading", { name: "Attitude card audit" })).toBeVisible();
  await expect(page.getByText("Evidence before advice")).toBeVisible();

  await page.getByRole("button", { name: "Evidence" }).click();
  await expect(page.getByText("先看证据，再给建议。")).toBeVisible();

  await page.getByRole("button", { name: "Disable" }).click();
  await expect(page.getByText("disabled", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Re-enable" }).click();
  await expect(page.getByText("proposed", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("textbox", { name: "Claim" }).fill("Evidence should be checked before guidance.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("edited", { exact: true })).toBeVisible();

  await page.goto("/test/workspaces/ws_demo/cards");
  await expect(page.getByRole("heading", { name: "Summary to card comparison" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Card-level records" })).toBeVisible();
});
