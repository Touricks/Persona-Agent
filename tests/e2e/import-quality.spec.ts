import { expect, test } from "@playwright/test";

const feishuText = `2026年6月10日 下午 1:59|1小时 7分钟 10秒

文字记录:
说话人 1 00:08
哈喽，面试官下午好。

说话人 2 00:10
诶，你好，孟凡石同学。
`;

test("user can import Feishu text and review import quality", async ({ page }) => {
  await page.goto("/import");

  await expect(page.getByRole("heading", { level: 1, name: "Import Quality" })).toBeVisible();
  await page.getByLabel("Raw source text").fill(feishuText);
  await page.getByRole("button", { name: "Import" }).click();

  await expect(page.getByText("ready")).toBeVisible();
  await expect(page.getByText("2 canonical timeline messages are available.")).toBeVisible();
  await expect(page.getByRole("cell", { name: "说话人 1" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "说话人 2" })).toBeVisible();
});
