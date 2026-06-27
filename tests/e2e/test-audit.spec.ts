import { expect, test } from "@playwright/test";

test("user can inspect v8 audit routes and contract surface", async ({ page }) => {
  await page.goto("/test");

  await expect(page.getByRole("heading", { level: 1, name: "V8 Audit" })).toBeVisible();
  await page.getByRole("button", { name: "Load Audit" }).click();

  await expect(page.getByText("PersonaDocument")).toBeVisible();
  await expect(page.getByRole("cell", { name: "/api/workspaces/{workspaceId}/persona-commits/build" })).toBeVisible();
  await expect(page.getByText("Restore creates a new commit")).toBeVisible();
});
