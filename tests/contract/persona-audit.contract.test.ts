import { describe, expect, it } from "vitest";

import { personaCommitAuditResponseSchema } from "@persona-agent/contracts";

describe("persona commit audit contract", () => {
  it("returns redacted commit manifest and change summary without DB internals", () => {
    const parsed = personaCommitAuditResponseSchema.parse({
      data: {
        commits: [
          {
            id: "commit_audit",
            workspaceId: "ws_audit",
            parentCommitId: "commit_parent",
            commitNumber: 2,
            trigger: "restore",
            commitHash: "hash_audit",
            sourceManifest: { sourceDocumentIds: ["src_audit"], sourceHashes: ["hash_source"] },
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
            affectedPersonIds: ["person_audit"],
            snapshotRefs: [{ personId: "person_audit", snapshotId: "snap_audit" }],
            changeSummary: {
              changedPersonIds: ["person_audit"],
              addedPatternCount: 0,
              disabledPatternCount: 0,
              changedIdentityFactCount: 1,
              evidenceGapCount: 0
            },
            createdAt: "2026-06-27T08:00:00.000Z"
          }
        ]
      }
    });

    expect(JSON.stringify(parsed)).not.toContain("sql");
    expect(parsed.data.commits[0]?.trigger).toBe("restore");
  });
});
