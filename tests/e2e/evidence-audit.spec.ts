import { expect, test } from "@playwright/test";

test("user can audit evidence without typing request JSON", async ({ page }) => {
  const workspaceId = `ws_e2e-evidence-${Date.now().toString(36)}`;
  await page.goto("/test/evidence");

  await expect(page.getByRole("heading", { level: 1, name: "Evidence Audit" })).toBeVisible();
  await page.getByLabel("Workspace").fill(workspaceId);
  await page.getByLabel("Primary message").fill("结论必须回到原文引用。");
  await page.getByLabel("Context message").fill("如果引用缺失，就先标记证据不足。");
  await page.getByLabel("Claim").fill("说话人要求结论必须回到原文引用。");
  await page.getByLabel("Quote").fill("结论必须回到原文引用");

  await page.getByRole("button", { name: "Build Windows" }).click();
  await expect(page.getByRole("cell", { name: "max_messages" })).toBeVisible();

  await page.getByRole("button", { name: "Parse Output" }).click();
  await expect(page.locator("pre").filter({ hasText: '"status": "ok"' }).last()).toBeVisible();

  await page.getByRole("button", { name: "Validate Observation" }).click();
  await expect(page.getByText("validated")).toBeVisible();
  await expect(page.getByLabel("Evidence refs").getByRole("cell", { name: "msg_evidence-primary" })).toBeVisible();
  await expect(page.getByLabel("Evidence refs").getByRole("cell", { name: "结论必须回到原文引用" })).toBeVisible();
});
