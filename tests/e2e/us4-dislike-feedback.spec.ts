import { expect, test } from "@playwright/test";

test("user submits dislike feedback and test surface can revoke guidance", async ({ page }) => {
  await page.goto("/workspaces/new");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByRole("button", { name: "Normalize timeline" }).click();
  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "ideal_role" }).click();
  await page.getByRole("combobox").nth(1).click();
  await page.getByRole("option", { name: "user" }).click();
  await page.getByRole("button", { name: "Confirm binding" }).click();
  await page.getByRole("button", { name: "Ask" }).click();

  await page.getByText("Dislike").click();
  await expect(page.getByRole("heading", { name: "Dislike feedback" })).toBeVisible();
  await page.getByRole("button", { name: "Submit feedback" }).click();
  await expect(page.getByText("Correction guidance saved.")).toBeVisible();

  await page.goto("/test/workspaces/ws_demo/corrections");
  await expect(page.getByRole("heading", { name: "Correction guidance" })).toBeVisible();
  await expect(page.getByText("active", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("revoked", { exact: true })).toBeVisible();
});
