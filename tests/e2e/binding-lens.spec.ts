import { expect, test } from "@playwright/test";

test("user can confirm a speaker binding, create an analysis lens, and save correction text", async ({ page }) => {
  await page.goto("/bindings");

  await expect(page.getByRole("heading", { name: "Binding And Analysis Lens" })).toBeVisible();

  await page.getByLabel("Source speaker").fill("说话人 1");
  await page.getByLabel("Display name").fill("Speaker One");
  await page.getByRole("button", { name: "Create Person" }).click();
  await expect(page.getByLabel("Person id")).toHaveValue(/^person_/u);

  await page.getByRole("button", { name: "Confirm Binding" }).click();
  await expect(page.getByText("binding confirmed")).toBeVisible();

  await page.getByLabel("Lens name").fill("Learn speaker one");
  await page.getByRole("button", { name: "Create Lens" }).click();
  await expect(page.getByText(/^lens lens_/u)).toBeVisible();

  await page.getByLabel("Correction text").fill("说话人 1 是同一个候选人。");
  await page.getByRole("button", { name: "Save Correction" }).click();
  await expect(page.getByText(/^correction msg_/u)).toBeVisible();
});
