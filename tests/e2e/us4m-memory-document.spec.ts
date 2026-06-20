import { expect, test } from "@playwright/test";

test("test memory audit shows rendered document and source-linked entries", async ({ page }) => {
  await page.goto("/test/workspaces/ws_demo/memory");
  await expect(page.getByRole("heading", { name: "Memory audit" })).toBeVisible();
  await expect(page.getByText("Indexer mode: noop")).toBeVisible();
  await expect(page.getByRole("cell", { name: "State uncertainty explicitly and cite answer boundaries." })).toBeVisible();
  await expect(page.getByText("correction_guidance:corr_1")).toBeVisible();
});
