import { expect, test } from "@playwright/test";

test("user can build a persona document and inspect evidence refs", async ({ page }) => {
  const workspaceId = `ws_e2e-profile-${Date.now().toString(36)}`;
  await page.goto("/persona/person_test");

  await expect(page.getByRole("heading", { level: 1, name: "Persona Profile" })).toBeVisible();
  await page.getByLabel("Workspace").fill(workspaceId);
  await page.getByLabel("Commit request JSON").fill(JSON.stringify(commitRequest("Prefers source-linked summaries."), null, 2));
  await page.getByLabel("Evidence trace JSON").fill(JSON.stringify(evidenceTrace(), null, 2));
  await page.getByRole("button", { name: "Build Commit" }).click();
  await expect(page.getByText(/^commit commit_/u)).toBeVisible();

  await page.getByRole("button", { name: "Build Persona Document" }).click();
  await expect(page.locator("p").filter({ hasText: "Prefers source-linked summaries." })).toBeVisible();

  await page.getByRole("button", { name: "Load Evidence Trace" }).click();
  await page.getByRole("button", { name: "Open Evidence" }).click();
  await expect(page.getByRole("dialog").getByRole("cell", { name: "evref_profile" })).toBeVisible();
  await expect(page.getByRole("dialog").getByText("0-31")).toBeVisible();
  await expect(page.getByRole("dialog").getByText("source-linked summaries")).toBeVisible();
});

function commitRequest(statement: string) {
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
              assertionEvidenceRefIds: ["evref_profile"]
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
    createdAt: "2026-06-27T06:00:00.000Z"
  };
}

function evidenceTrace() {
  return {
    observationRecords: [
      {
        id: "obs_profile",
        workspaceId: "ws_test",
        personId: "person_test",
        sourceDocumentId: "src_test",
        evidenceWindowId: "win_profile",
        domain: "core",
        patternKey: { domain: "core", key: "core_motivation" },
        claim: "Prefers source-linked summaries.",
        evidenceRefIds: ["evref_profile"],
        counterEvidenceRefIds: [],
        firstObservedAt: "2026-06-27T06:00:00.000Z",
        lastObservedAt: "2026-06-27T06:00:00.000Z",
        validationStatus: "validated",
        createdAt: "2026-06-27T06:00:00.000Z"
      }
    ],
    evidenceRefs: [
      {
        id: "evref_profile",
        workspaceId: "ws_test",
        sourceDocumentId: "src_test",
        evidenceWindowId: "win_profile",
        canonicalMessageId: "msg_profile",
        sourceMessageId: "source_profile",
        speakerPersonId: "person_test",
        timestamp: "2026-06-27T06:00:00.000Z",
        quote: "source-linked summaries",
        sourceSpan: { startOffset: 0, endOffset: 31 },
        quoteMatchStatus: "exact",
        dedupeKey: "dedupe_profile",
        createdAt: "2026-06-27T06:00:00.000Z"
      }
    ],
    evidenceWindows: [
      {
        id: "win_profile",
        workspaceId: "ws_test",
        sourceDocumentId: "src_test",
        policyVersion: "window_policy_v1",
        messageIds: ["msg_profile"],
        participantPersonIds: ["person_test"],
        unresolvedSpeakerLabels: [],
        startTimestamp: "2026-06-27T06:00:00.000Z",
        endTimestamp: "2026-06-27T06:00:00.000Z",
        buildReason: "max_messages",
        createdAt: "2026-06-27T06:00:00.000Z"
      }
    ],
    timelineMessages: [
      {
        id: "msg_profile",
        sourceDocumentId: "src_test",
        sourceMessageId: "source_profile",
        orderIndex: 0,
        timestamp: "2026-06-27T06:00:00.000Z",
        sourceSpeakerLabel: "Speaker",
        text: "Prefers source-linked summaries.",
        replyTo: [],
        sourceSpan: { startOffset: 0, endOffset: 31 },
        parserQuality: "exact",
        messageType: "human_message"
      }
    ]
  };
}
