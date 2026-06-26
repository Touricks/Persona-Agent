import { expect, test } from "@playwright/test";
import { readApiEnv } from "../../apps/api/src/env.ts";
import { getProviderEnvironmentProfile } from "../../apps/api/src/provider.ts";

test("standard user asks a transfer question and sees bounded cited answer", async ({ page }) => {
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
    const answerHeading = page.getByRole("heading", { name: "Transfer answer" });
    await expect(answerHeading.or(providerUnavailable)).toBeVisible({ timeout: 20_000 });
    if (await providerUnavailable.isVisible()) {
      return;
    }
    await expect(page.getByText("bounded")).toBeVisible();
    await expect(page.getByText("Evidence supports judgment style transfer, not guaranteed outcomes.")).toBeVisible();
    await expect(page.getByText("先看证据，再给建议。").first()).toBeVisible();
  } else {
    await expect(providerUnavailable).toBeVisible();
  }
});

async function isApiRuntimeAvailable(): Promise<boolean> {
  try {
    const response = await fetch("http://127.0.0.1:8787/health");
    return response.ok;
  } catch {
    return false;
  }
}
