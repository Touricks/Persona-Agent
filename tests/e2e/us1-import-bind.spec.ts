import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

test("user imports a transcript and confirms speaker binding", async ({ page }) => {
  await page.goto("/workspaces/new");
  await expect(page.getByRole("heading", { name: "Judgment Transfer Console" })).toBeVisible();

  await page.getByLabel("Display name").fill("Mentor learning space");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/workspaces\/ws_/);

  await expect(page.getByRole("button", { name: "Previous" })).toBeDisabled();
  await expect(page.getByRole("button", { exact: true, name: "Next" })).toBeDisabled();
  await page.getByRole("button", { name: "Normalize timeline" }).click();
  await expect(page.getByRole("heading", { name: "Timeline review" })).toBeVisible();
  await expect(page.getByText("1. Mentor")).toBeVisible();
  await expect(page.getByText("2. Student")).toBeVisible();
  await expect(page.getByRole("button", { exact: true, name: "Next" })).toBeEnabled();
  await page.getByRole("button", { exact: true, name: "Next" }).click();

  await expect(page.getByRole("button", { name: "Confirm binding" })).toBeDisabled();
  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "ideal_role" }).click();
  await page.getByRole("combobox").nth(1).click();
  await page.getByRole("option", { name: "user" }).click();

  await page.getByRole("button", { name: "Confirm binding" }).click();
  await expect(page.getByText("Binding complete")).toBeVisible();
});

test("user imports a Feishu transcript and sees Feishu source speakers", async ({ page }) => {
  await page.goto("/workspaces/new");
  await page.getByLabel("Display name").fill("Feishu import space");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/workspaces\/ws_/);

  const feishuText = readFileSync("reference/input_example/feishu_log.txt", "utf8");
  await page.getByLabel("Import format").click();
  await page.getByRole("option", { name: "Feishu .txt" }).click();
  await page.getByLabel("Transcript text").fill(feishuText);
  await page.getByRole("button", { name: "Normalize timeline" }).click();

  await expect(page.getByRole("heading", { name: "Timeline review" })).toBeVisible();
  await expect(page.locator("p").filter({ hasText: /^1\. 说话人 1$/ })).toBeVisible();
  await expect(page.locator("p").filter({ hasText: /^2\. 说话人 2$/ })).toBeVisible();
  await expect(page.locator("p").filter({ hasText: /^3\. 说话人 1$/ })).toBeVisible();
  await page.getByRole("button", { exact: true, name: "Next" }).click();
  await expect(page.locator('input[value="说话人 1"]').first()).toBeVisible();
  await expect(page.locator('input[value="说话人 2"]').first()).toBeVisible();
});
