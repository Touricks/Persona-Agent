import { expect, test } from "@playwright/test";

test("standard user asks a transfer question and sees bounded cited answer", async ({ page }) => {
  await page.goto("/workspaces/new");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByRole("button", { name: "Normalize timeline" }).click();

  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "ideal_role" }).click();
  await page.getByRole("combobox").nth(1).click();
  await page.getByRole("option", { name: "user" }).click();
  await page.getByRole("button", { name: "Confirm binding" }).click();

  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByRole("heading", { name: "Transfer answer" })).toBeVisible();
  await expect(page.getByText("bounded")).toBeVisible();
  await expect(page.getByText("Evidence supports judgment style transfer, not guaranteed outcomes.")).toBeVisible();
  await expect(page.getByText("先看证据，再给建议。").nth(2)).toBeVisible();
});
