import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const profilePage = resolve(process.cwd(), "apps/web/app/persona/[personId]/page.tsx");

test("formal profile page does not contain browser-side manual memory DTO builders", () => {
  const source = readFileSync(profilePage, "utf8");

  expect(source).not.toContain("buildCommitBuildRequest");
  expect(source).not.toContain("buildEvidenceTrace");
  expect(source).not.toContain("snapshotSeeds");
  expect(source).not.toContain("pipelineManifest");
  expect(source).not.toContain("Source hash");
  expect(source).not.toContain("Evidence ref");
  expect(source).not.toContain("Source message");
  expect(source).not.toContain("Identity statement");
});
