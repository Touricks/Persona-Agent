import { expect, test } from "@playwright/test";

test("user can create version history and restore a previous persona commit", async ({ page }) => {
  const workspaceId = `ws_e2e-version-${Date.now().toString(36)}`;
  await page.goto("/persona/person_test");

  await page.getByLabel("Workspace").fill(workspaceId);
  await page.getByLabel("Commit request JSON").fill(JSON.stringify(commitRequest("Initial evidence preference.", "2026-06-27T06:10:00.000Z"), null, 2));
  await page.getByRole("button", { name: "Build Commit" }).click();
  await expect(page.locator("p").filter({ hasText: "Initial evidence preference." })).toBeVisible();

  await page.getByLabel("Commit request JSON").fill(JSON.stringify(commitRequest("Updated concise preference.", "2026-06-27T06:20:00.000Z"), null, 2));
  await page.getByRole("button", { name: "Build Commit" }).click();
  await expect(page.locator("p").filter({ hasText: "Updated concise preference." })).toBeVisible();

  await expect(page.getByRole("row", { name: /^1 commit_/u })).toBeVisible();
  await expect(page.getByRole("row", { name: /^2 commit_/u })).toBeVisible();

  await page.getByRole("button", { name: "Restore First Version" }).click();
  await expect(page.getByRole("dialog", { name: "Restore First Version" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm Restore" }).click();
  await expect(page.getByText(/^restore commit_/u)).toBeVisible();
});

function commitRequest(statement: string, createdAt: string) {
  return {
    currentHead: {
      workspaceId: "ws_test",
      updatedAt: "2026-06-26T00:00:00.000Z"
    },
    trigger: "source_merge",
    sourceManifest: {
      sourceDocumentIds: ["src_test"],
      sourceHashes: ["hash_source"]
    },
    pipelineManifest: {
      parserVersion: "parser-v1",
      windowPolicyVersion: "window-v1",
      extractorSchemaVersions: {
        core: "core-v1",
        dialogue: "dialogue-v1",
        decision: "decision-v1",
        relationship: "relationship-v1",
        topic: "topic-v1"
      },
      aggregationPolicyVersion: "aggregation-v1"
    },
    snapshotSeeds: [
      {
        personId: "person_test",
        coreProfile: {
          id: "core_person_test",
          workspaceId: "ws_test",
          personId: "person_test",
          snapshotId: "snap_seed",
          identityFacts: [
            {
              statement,
              assertionEvidenceRefIds: ["evref_version"]
            }
          ],
          valueSystem: {},
          generatedAt: "2026-06-27T00:00:00.000Z"
        },
        dialogueProfile: {
          personId: "person_test",
          snapshotId: "snap_seed",
          patterns: {},
          generatedAt: "2026-06-27T00:00:00.000Z"
        },
        decisionProfile: {
          personId: "person_test",
          snapshotId: "snap_seed",
          patterns: {},
          generatedAt: "2026-06-27T00:00:00.000Z"
        },
        relationshipMemories: [],
        topicMemories: [],
        evidenceGaps: []
      }
    ],
    createdAt
  };
}
