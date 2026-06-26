import { expect, test } from "@playwright/test";

test("AI fixture boundary pages render named package fixtures", async ({ page }) => {
  await page.goto("/test/workspaces/ws_demo");
  await expect(page.getByText("Evidence before advice")).toBeVisible();
  await expect(page.getByText("先看证据，再给建议。")).toBeVisible();

  await page.goto("/test/workspaces/ws_demo/memory");
  await expect(page.getByRole("cell", { name: "State uncertainty explicitly and cite answer boundaries." })).toBeVisible();
});
