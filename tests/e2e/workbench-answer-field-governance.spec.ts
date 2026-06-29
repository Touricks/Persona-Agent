import { expect, test } from "@playwright/test";

test("formal answer workbench keeps question as the only business free text field", async ({ page, request }) => {
  const workspaceId = `ws_e2e-workbench-answer-${Date.now().toString(36)}`;
  const personId = "person_workbench-answer";
  const commitResponse = await request.post(`http://127.0.0.1:8787/api/workspaces/${workspaceId}/persona-commits/build`, {
    data: commitRequest(workspaceId, personId)
  });
  expect(commitResponse.ok()).toBeTruthy();

  await page.goto(`/persona/${personId}/answer`);
  await page.getByLabel("Workspace").fill(workspaceId);

  await expect(page.getByRole("heading", { level: 1, name: "Persona Answer" })).toBeVisible();
  await expect(page.getByLabel("Persona commit id")).toHaveCount(0);
  await expect(page.getByLabel("Answer mode")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Person" })).toHaveAttribute("readonly", "");
  await expect(page.getByRole("combobox", { name: "Persona commit" })).toContainText("active");
  await expect(page.getByLabel("Question")).toBeEditable();
});

function commitRequest(workspaceId: string, personId: string) {
  const generatedAt = "2026-06-28T02:00:00.000Z";
  return {
    currentHead: {
      workspaceId,
      updatedAt: generatedAt
    },
    trigger: "source_merge",
    sourceManifest: {
      sourceDocumentIds: ["src_workbench-answer"],
      sourceHashes: ["hash_workbench-answer"]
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
        personId,
        coreProfile: {
          id: `core_${personId}`,
          workspaceId,
          personId,
          snapshotId: "snap_seed",
          identityFacts: [],
          valueSystem: {},
          generatedAt
        },
        dialogueProfile: {
          personId,
          snapshotId: "snap_seed",
          patterns: {},
          generatedAt
        },
        decisionProfile: {
          personId,
          snapshotId: "snap_seed",
          patterns: {},
          generatedAt
        },
        relationshipMemories: [],
        topicMemories: [],
        evidenceGaps: []
      }
    ],
    createdAt: generatedAt
  };
}
