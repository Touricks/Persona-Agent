import { expect, test } from "@playwright/test";
import { readApiEnv } from "../../apps/api/src/env.ts";
import { getProviderEnvironmentProfile } from "../../apps/api/src/provider.ts";

test("user submits dislike feedback and test surface can revoke guidance", async ({ page }) => {
  const providerProfile = getProviderEnvironmentProfile(readApiEnv());
  await page.goto("/workspaces/new");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByRole("button", { name: "Normalize timeline" }).click();
  await page.getByRole("button", { exact: true, name: "Next" }).click();
  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "ideal_role" }).click();
  await page.getByRole("combobox").nth(1).click();
  await page.getByRole("option", { name: "user" }).click();
  await page.getByRole("button", { name: "Confirm binding" }).click();
  await page.getByRole("button", { exact: true, name: "Next" }).click();
  await page.getByRole("button", { name: "Ask" }).click();
  const providerUnavailable = page.getByText(/provider-unavailable/);

  if (providerProfile.healthStatus === "healthy" && (await isApiRuntimeAvailable())) {
    const dislikeButton = page.getByText("Dislike");
    await expect(dislikeButton.or(providerUnavailable)).toBeVisible({ timeout: 20_000 });
    if (!(await providerUnavailable.isVisible())) {
      await dislikeButton.click();
      await expect(page.getByRole("heading", { name: "Dislike feedback" })).toBeVisible();
      await page.getByRole("button", { name: "Submit feedback" }).click();
      await expect(page.getByText("Correction guidance saved.")).toBeVisible();
    }
  } else {
    await expect(providerUnavailable).toBeVisible();
  }

  await page.goto("/test/workspaces/ws_demo/corrections");
  await expect(page.getByRole("heading", { name: "Correction guidance" })).toBeVisible();
  await expect(page.getByText("active", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("revoked", { exact: true })).toBeVisible();
});

async function isApiRuntimeAvailable(): Promise<boolean> {
  try {
    const response = await fetch("http://127.0.0.1:8787/health");
    return response.ok;
  } catch {
    return false;
  }
}
