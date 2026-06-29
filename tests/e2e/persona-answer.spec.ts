import { expect, test } from "@playwright/test";

test("user can request a commit-pinned persona answer and inspect the trace boundary", async ({ page, request }) => {
  const workspaceId = `ws_e2e-answer-${Date.now().toString(36)}`;
  const personId = "person_test";
  const commitResponse = await request.post(`http://127.0.0.1:8787/api/workspaces/${workspaceId}/persona-commits/build`, {
    data: commitRequest(workspaceId, personId)
  });
  expect(commitResponse.ok()).toBeTruthy();
  const commitJson = await commitResponse.json();
  const commitId = commitJson.data.commit.id as string;

  await page.goto("/persona/person_test/answer");

  await expect(page.getByRole("heading", { level: 1, name: "Persona Answer" })).toBeVisible();
  await page.getByLabel("Workspace").fill(workspaceId);
  await expect(page.getByLabel("Persona commit id")).toHaveCount(0);
  await expect(page.getByLabel("Answer mode")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Persona commit" })).toContainText("active");
  await page.getByLabel("Question").fill("What should I infer?");
  await page.getByRole("button", { name: "Generate Answer" }).click();

  await expect(page.getByText("no_answer")).toBeVisible();
  await expect(page.locator("span").filter({ hasText: commitId })).toBeVisible();
  await expect(page.locator("span").filter({ hasText: "gap_answer" })).toBeVisible();
  await expect(page.getByText("No answer is available")).toBeVisible();
});

function commitRequest(workspaceId: string, personId: string) {
  const generatedAt = "2026-06-27T08:00:00.000Z";
  return {
    currentHead: {
      workspaceId,
      updatedAt: "2026-06-26T00:00:00.000Z"
    },
    trigger: "source_merge",
    sourceManifest: {
      sourceDocumentIds: ["src_answer"],
      sourceHashes: ["hash_answer"]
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
          id: "core_answer",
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
        evidenceGaps: [
          {
            id: "gap_answer",
            personId,
            domain: "decision",
            description: "No decision evidence is present for this question.",
            evidenceRefIds: [],
            createdAt: generatedAt
          }
        ]
      }
    ],
    createdAt: generatedAt
  };
}
