import { describe, expect, it } from "vitest";

import {
  candidateObservationSchema,
  numericContentGuardPolicySchema,
  personaRepositoryCommitSchema
} from "@persona-agent/contracts";

describe("v8 Phase 0 contracts", () => {
  it("rejects provider-owned confidence and identity fields on candidate observations", () => {
    const parsed = candidateObservationSchema.safeParse({
      claim: "The speaker asks for source-backed evidence in this window.",
      evidence: [{ messageId: "msg_1", quote: "Show me the source first." }],
      confidence: 0.92,
      subjectPersonId: "person_1"
    });

    expect(parsed.success).toBe(false);
  });

  it("parses the numeric content guard policy defaults", () => {
    expect(
      numericContentGuardPolicySchema.parse({
        forbidModelGeneratedNumbersIn: [
          "candidate_claim",
          "pattern_statement",
          "pattern_summary",
          "behavioral_implications",
          "answer_text"
        ],
        allowedNumbers: [
          "numbers_verbatim_in_quote",
          "system_computed_evidence_counts",
          "system_computed_timestamps",
          "commit_number",
          "source_span",
          "token_cost_metrics"
        ]
      })
    ).toMatchObject({
      allowedNumbers: expect.arrayContaining(["commit_number"])
    });
  });

  it("requires snapshot commit manifests and snapshot refs", () => {
    const parsed = personaRepositoryCommitSchema.parse({
      id: "commit_1",
      workspaceId: "ws_1",
      commitNumber: 0,
      trigger: "source_merge",
      commitHash: "hash_1",
      sourceManifest: {
        sourceDocumentIds: ["src_1"],
        sourceHashes: ["source_hash_1"]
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
      affectedPersonIds: ["person_1"],
      snapshotRefs: [{ personId: "person_1", snapshotId: "snap_1" }],
      changeSummary: {
        changedPersonIds: ["person_1"],
        addedPatternCount: 0,
        disabledPatternCount: 0,
        changedIdentityFactCount: 0,
        evidenceGapCount: 0
      },
      createdAt: "2026-06-26T00:00:00.000Z"
    });

    expect(parsed.snapshotRefs).toHaveLength(1);
  });
});
