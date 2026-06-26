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
        forbidModelGeneratedNumbers: true,
        forbidModelGeneratedFrequencyClaims: true,
        forbidModelGeneratedStabilityClaims: true,
        allowQuotedNumbers: true,
        allowSystemComputedCounts: true
      })
    ).toMatchObject({
      forbidModelGeneratedNumbers: true,
      allowSystemComputedCounts: true
    });
  });

  it("requires snapshot commit manifests and snapshot refs", () => {
    const parsed = personaRepositoryCommitSchema.parse({
      id: "commit_1",
      workspaceId: "ws_1",
      commitNumber: 0,
      trigger: "source_merge",
      commitHash: "hash_1",
      sourceManifestHash: "source_hash_1",
      pipelineManifestHash: "pipeline_hash_1",
      snapshotRefs: [{ personId: "person_1", snapshotId: "snap_1" }],
      changeSummary: "Initial source merge.",
      createdAt: "2026-06-26T00:00:00.000Z"
    });

    expect(parsed.snapshotRefs).toHaveLength(1);
  });
});
