import { expect, test } from "@playwright/test";

test("test evidence gap audit shows unsupported questions are not persona facts", async ({ page }) => {
  await page.goto("/test/workspaces/ws_demo/evidence-gaps");
  await expect(page.getByRole("heading", { name: "Evidence gap audit" })).toBeVisible();
  await expect(page.getByText("Unsupported questions stay as follow-up gaps, not attitude cards.")).toBeVisible();
  await expect(page.getByRole("cell", { name: "What will the weather be tomorrow?" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "2" })).toBeVisible();
});
