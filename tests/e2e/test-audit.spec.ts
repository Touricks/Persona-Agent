import { expect, test } from "@playwright/test";

test("user can inspect v8 audit routes and contract surface", async ({ page }) => {
  await page.goto("/test");

  await expect(page.getByRole("heading", { level: 1, name: "V8 Audit" })).toBeVisible();
  await page.getByRole("button", { name: "Load Audit" }).click();

  await expect(page.getByText("PersonaDocument")).toBeVisible();
  await expect(page.getByRole("cell", { name: "/api/workspaces/{workspaceId}/persona-commits/build" })).toBeVisible();
  await expect(page.getByText("Restore creates a new commit")).toBeVisible();
  const providerTraceTable = page.getByRole("table", { name: "Provider trace audit" });
  await expect(providerTraceTable).toBeVisible();
  await expect(providerTraceTable.getByRole("columnheader", { name: "Parse" })).toBeVisible();
  await expect(providerTraceTable.getByRole("columnheader", { name: "Raw Audit" })).toBeVisible();
  await expect(providerTraceTable.getByRole("columnheader", { name: "Reason" })).toBeVisible();
  await expect(page.getByText("TEXT_API_KEY")).toHaveCount(0);
});

test("evidence fixture page is explicitly scoped as Test Audit", async ({ page }) => {
  await page.goto("/test/evidence");

  await expect(page.getByRole("heading", { level: 1, name: "Evidence Audit" })).toBeVisible();
  await expect(page.getByText("Test Audit")).toBeVisible();
  await expect(page.getByLabel("Source document")).toBeVisible();
  await expect(page.getByLabel("Quote")).toBeVisible();
});
