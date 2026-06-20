import { expect, test } from "@playwright/test";

test("user imports a transcript and confirms speaker binding", async ({ page }) => {
  await page.goto("/workspaces/new");
  await expect(page.getByRole("heading", { name: "Judgment Transfer Console" })).toBeVisible();

  await page.getByLabel("Display name").fill("Mentor learning space");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/workspaces\/ws_/);

  await page.getByRole("button", { name: "Normalize timeline" }).click();
  await expect(page.getByRole("heading", { name: "Timeline review" })).toBeVisible();
  await expect(page.getByText("1. Mentor")).toBeVisible();
  await expect(page.getByText("2. Student")).toBeVisible();

  await expect(page.getByRole("button", { name: "Confirm binding" })).toBeDisabled();
  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "ideal_role" }).click();
  await page.getByRole("combobox").nth(1).click();
  await page.getByRole("option", { name: "user" }).click();

  await page.getByRole("button", { name: "Confirm binding" }).click();
  await expect(page.getByText("Binding complete")).toBeVisible();
});
