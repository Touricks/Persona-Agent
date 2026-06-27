import { expect, test } from "@playwright/test";

test("user can request a commit-pinned persona answer and inspect the trace boundary", async ({ page }) => {
  await page.goto("/persona/person_test/answer");

  await expect(page.getByRole("heading", { level: 1, name: "Persona Answer" })).toBeVisible();
  await page.getByLabel("Persona document JSON").fill(JSON.stringify(personaDocument(), null, 2));
  await page.getByLabel("Question").fill("What should I infer?");
  await page.getByRole("button", { name: "Generate Answer" }).click();

  await expect(page.getByText("no_answer")).toBeVisible();
  await expect(page.locator("span").filter({ hasText: "commit_answer" })).toBeVisible();
  await expect(page.locator("span").filter({ hasText: "gap_answer" })).toBeVisible();
  await expect(page.getByText("No answer is available")).toBeVisible();
});

function personaDocument() {
  const generatedAt = "2026-06-27T08:00:00.000Z";
  return {
    workspaceId: "ws_test",
    personId: "person_test",
    personaCommitId: "commit_answer",
    commitNumber: 1,
    coreProfile: {
      id: "core_answer",
      workspaceId: "ws_test",
      personId: "person_test",
      snapshotId: "snap_answer",
      identityFacts: [],
      valueSystem: {},
      generatedAt
    },
    dialogueProfile: {
      personId: "person_test",
      snapshotId: "snap_answer",
      patterns: {},
      generatedAt
    },
    decisionProfile: {
      personId: "person_test",
      snapshotId: "snap_answer",
      patterns: {},
      generatedAt
    },
    relationshipMemories: [],
    topicMemories: [],
    evidenceGaps: [
      {
        id: "gap_answer",
        personId: "person_test",
        domain: "decision",
        description: "No decision evidence is present for this question.",
        evidenceRefIds: [],
        createdAt: generatedAt
      }
    ],
    dynamicContext: [],
    generatedAt
  };
}
