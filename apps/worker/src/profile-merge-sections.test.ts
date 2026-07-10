// Pure unit tests for the DB-free per-section merge helpers. Focused here on the directed relationship
// counterpart resolution (resolveRelationshipCounterpartRoleId) and its dual-target self-exclusion: a
// role can never be its own relationship counterpart, so a scope-hint label that resolves to the
// document's own target role plus another role must drop self before the uniqueness decision. No
// Postgres is touched; the document, observation, and counterpart candidates are injected fixtures.
import { describe, expect, test } from "vitest";
import type { PersonaDocument, ProfileCandidateObservationView } from "@persona-memory/contracts";
import type { ProfileMergeCounterpartCandidate } from "@persona-memory/db";
import { resolveRelationshipCounterpartRoleId } from "./profile-merge-sections";

// Builds a minimal single-truth PersonaDocument carrying only the targetRoleId the resolver reads.
function documentWithTarget(targetRoleId: string): PersonaDocument {
  return {
    workspaceId: "workspace_1",
    targetRoleId,
    personaCommitId: "persona_commit_1",
    roleProfile: { summary: "s", identityFacts: [], valuesAndMotivations: [], preferencesAndBoundaries: [] },
    dialogueStyleProfile: { summary: "s", tonePatterns: [], expressionPatterns: [], repairAndBoundaryPatterns: [] },
    decisionActionProfile: { currentSummary: "尚无决策记录。", records: [] },
    relationshipMemories: [],
    topicMemories: []
  };
}

// Builds a relationship observation whose only evidence is spoken by the document's own target role
// (no non-target speaker), forcing resolution to fall through to the counterpart scope hint.
function relationshipObservation(counterpartSpeakerLabel: string): ProfileCandidateObservationView {
  return {
    observationRecordId: "observation_rel",
    workspaceId: "workspace_1",
    profileBuildRunId: "profile_build_run_1",
    targetRoleId: "role_self",
    section: "relationship_memory",
    claim: "我在面试里配合面试官完成了自我介绍。",
    scope: { scopeHint: { counterpartSpeakerLabel } },
    verification: {
      validationStatus: "accepted",
      evidenceRefIds: ["evidence_1"],
      evidenceRefs: [
        {
          evidenceRefId: "evidence_1",
          sourceDocumentId: "source_1",
          canonicalMessageId: "message_1",
          sourceMessageId: "m1",
          speakerRoleId: "role_self",
          quote: "自我介绍",
          quoteMatchStatus: "exact",
          evidenceRole: "support",
          createdAt: "2026-07-03T00:00:00.000Z"
        }
      ]
    },
    createdAt: "2026-07-03T00:00:00.000Z"
  };
}

describe("resolveRelationshipCounterpartRoleId dual-target self-exclusion", () => {
  // A target-class counterpart named by the scope hint resolves through counterpartCandidates when the
  // observation carries no non-target evidence speaker.
  test("resolves a target-class counterpart named by the scope hint", () => {
    const document = documentWithTarget("role_self");
    const candidates: ProfileMergeCounterpartCandidate[] = [
      { roleId: "role_interviewer", labels: ["说话人 2", "字节一面面试官"] },
      { roleId: "role_self", labels: ["说话人 1", "我"] }
    ];
    const warnings: string[] = [];

    const resolved = resolveRelationshipCounterpartRoleId(document, relationshipObservation("字节一面面试官"), candidates, warnings);

    expect(resolved).toBe("role_interviewer");
    expect(warnings).toHaveLength(0);
  });

  // The label matches both the document's own target role and another role: after dropping self the
  // remaining role resolves uniquely rather than tripping the ambiguity guard.
  test("drops the document's own target role before the uniqueness decision", () => {
    const document = documentWithTarget("role_self");
    const candidates: ProfileMergeCounterpartCandidate[] = [
      { roleId: "role_self", labels: ["共享标签"] },
      { roleId: "role_interviewer", labels: ["共享标签"] }
    ];
    const warnings: string[] = [];

    const resolved = resolveRelationshipCounterpartRoleId(document, relationshipObservation("共享标签"), candidates, warnings);

    expect(resolved).toBe("role_interviewer");
    expect(warnings).toHaveLength(0);
  });

  // The label matches only the document's own target role: after self-exclusion nothing remains, so the
  // counterpart is unresolved and a warning is recorded (never resolves the role as its own counterpart).
  test("returns undefined and warns unresolved when only the own target role matches", () => {
    const document = documentWithTarget("role_self");
    const candidates: ProfileMergeCounterpartCandidate[] = [{ roleId: "role_self", labels: ["我"] }];
    const warnings: string[] = [];

    const resolved = resolveRelationshipCounterpartRoleId(document, relationshipObservation("我"), candidates, warnings);

    expect(resolved).toBeUndefined();
    expect(warnings.some((warning) => warning.includes("unresolved"))).toBe(true);
  });
});
