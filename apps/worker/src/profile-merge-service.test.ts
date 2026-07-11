// Unit tests for deterministic and LLM-decision Profile Build merge behavior.
import { expect, test, vi } from "vitest";
import type { PersonaDocument, ProfileCandidateObservationView, ProfileMergeModelOutput } from "@persona-memory/contracts";
import type { ProfileBuildRepository, ProfileMergeTargetInput } from "@persona-memory/db";
import { runProfileMergeAndVersion } from "./profile-merge-service";
import {
  ProfileMergeProviderError,
  truncationRetryMaxOutputTokens,
  type ProfileMergeProvider,
  type ProfileMergeProviderRequest
} from "./profile-merge-provider";

// Verifies accepted relationship observations can resolve counterparts from backend-owned scope hints.
test("merge writes relationship memory from accepted scope counterpart when evidence is target support", async () => {
  let savedDocument: PersonaDocument | undefined;
  const repository = {
    getProfileBuildRun: async () => ({
      id: "profile_build_run_1",
      workspaceId: "workspace_1",
      sourceDocumentIds: ["source_1"],
      targetRoleIds: ["role_target"],
      contextRoleIds: ["role_context"],
      otherRoleIds: [],
      status: "running",
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1",
      resultSummary: {},
      warnings: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }),
    getProfileBuildStep: async () => undefined,
    markProfileBuildStepRunning: async () => undefined,
    getProfileMergeInput: async () =>
      ({
        acceptedObservations: [relationshipObservation()],
        counterpartCandidates: [
          {
            roleId: "role_context",
            labels: ["Context", "Speaker B"]
          }
        ],
        rejectedObservationCount: 0,
        run: {
          id: "profile_build_run_1",
          workspaceId: "workspace_1",
          sourceDocumentIds: ["source_1"],
          targetRoleIds: ["role_target"],
          contextRoleIds: ["role_context"],
          otherRoleIds: [],
          status: "running",
          policyVersion: "policy.v1",
          promptVersion: "prompt.v1",
          resultSummary: {},
          warnings: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        },
        targetRoleId: "role_target",
        totalObservationCount: 1
      }) as ProfileMergeTargetInput & { counterpartCandidates: Array<{ labels: string[]; roleId: string }> },
    markProfileBuildMergeSucceeded: async () => undefined,
    completeProfileBuildNoDelta: async () => undefined,
    finalizeProfileBuildRunCompleted: async () => ({ run: { status: "completed" } }),
    savePersonaVersion: async (input: { personaDocument: PersonaDocument }) => {
      savedDocument = input.personaDocument;
      return { status: "completed", commit: { id: "persona_commit_1" }, documentHash: "hash_1" };
    },
    cleanupSourceRetentionAfterMerge: async () => ({
      workspaceId: "workspace_1",
      profileBuildRunId: "profile_build_run_1",
      discardedSourceDocumentIds: [],
      redactedCanonicalMessageCount: 0
    }),
    finalizeProfileBuildTrace: async () => ({ profileBuildRunId: "profile_build_run_1" })
  } as unknown as ProfileBuildRepository;

  const result = await runProfileMergeAndVersion({
    repository,
    workspaceId: "workspace_1",
    profileBuildRunId: "profile_build_run_1"
  });

  expect(result.mergeResults[0]?.changedSections).toContain("relationship_memory");
  expect(savedDocument?.relationshipMemories).toHaveLength(1);
  expect(savedDocument?.relationshipMemories[0]?.counterpartRoleId).toBe("role_context");
});

// Verifies parenthetical-alias counterpart hints (玩家（旅行者） style) resolve through the label
// variants, and an evidenced perceivedCounterpartView statement rides along onto the pending entry.
test("merge resolves parenthetical counterpart hints and attaches the evidenced counterpart view", async () => {
  let savedDocument: PersonaDocument | undefined;
  const observation = relationshipObservation();
  const observationWithAliasAndView: ProfileCandidateObservationView = {
    ...observation,
    scope: {
      scopeHint: { counterpartSpeakerLabel: "Speaker B（别名乙）", topicLabel: "Trust" },
      perceivedCounterpartView: "对方认为目标人物值得信赖。"
    }
  };
  const repository = {
    getProfileBuildRun: async () => ({
      id: "profile_build_run_1",
      workspaceId: "workspace_1",
      sourceDocumentIds: ["source_1"],
      targetRoleIds: ["role_target"],
      contextRoleIds: ["role_context"],
      otherRoleIds: [],
      status: "running",
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1",
      resultSummary: {},
      warnings: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }),
    getProfileBuildStep: async () => undefined,
    markProfileBuildStepRunning: async () => undefined,
    getProfileMergeInput: async () =>
      ({
        acceptedObservations: [observationWithAliasAndView],
        counterpartCandidates: [{ roleId: "role_context", labels: ["Context", "Speaker B"] }],
        rejectedObservationCount: 0,
        run: {
          id: "profile_build_run_1",
          workspaceId: "workspace_1",
          sourceDocumentIds: ["source_1"],
          targetRoleIds: ["role_target"],
          contextRoleIds: ["role_context"],
          otherRoleIds: [],
          status: "running",
          policyVersion: "policy.v1",
          promptVersion: "prompt.v1",
          resultSummary: {},
          warnings: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        },
        targetRoleId: "role_target",
        totalObservationCount: 1
      }) as ProfileMergeTargetInput & { counterpartCandidates: Array<{ labels: string[]; roleId: string }> },
    markProfileBuildMergeSucceeded: async () => undefined,
    completeProfileBuildNoDelta: async () => undefined,
    finalizeProfileBuildRunCompleted: async () => ({ run: { status: "completed" } }),
    savePersonaVersion: async (input: { personaDocument: PersonaDocument }) => {
      savedDocument = input.personaDocument;
      return { status: "completed", commit: { id: "persona_commit_1" }, documentHash: "hash_1" };
    },
    cleanupSourceRetentionAfterMerge: async () => ({
      workspaceId: "workspace_1",
      profileBuildRunId: "profile_build_run_1",
      discardedSourceDocumentIds: [],
      redactedCanonicalMessageCount: 0
    }),
    finalizeProfileBuildTrace: async () => ({ profileBuildRunId: "profile_build_run_1" })
  } as unknown as ProfileBuildRepository;

  await runProfileMergeAndVersion({ repository, workspaceId: "workspace_1", profileBuildRunId: "profile_build_run_1" });

  const memory = savedDocument?.relationshipMemories[0];
  expect(memory?.counterpartRoleId).toBe("role_context");
  const view = memory?.entries[0]?.perceivedCounterpartView?.[0];
  expect(view?.statement).toBe("对方认为目标人物值得信赖。");
  expect(view?.evidenceRefs[0]).toEqual({ messageId: "message_1", quote: "A sample" });
});

// Verifies LLM add and merge_into decisions are applied with strategy metadata and provider trace rows.
test("llm merge applies add and merge_into decisions and records a parsed provider trace", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_add"), dialogueObservation("observation_merge", "Prefers direct answers under pressure.")],
    previousDocument: previousDocumentWithTonePattern(),
    modelOutput: {
      decisions: [
        { observationRecordId: "observation_add", action: "add", subsection: "expressionPatterns" },
        {
          observationRecordId: "observation_merge",
          action: "merge_into",
          subsection: "tonePatterns",
          targetItemId: "profile_pattern_existing",
          revisedSummary: "Keeps a concise, direct tone even under pressure."
        }
      ],
      sectionSummaries: [{ section: "dialogue_style", summary: "Concise and direct, also under pressure." }]
    }
  });

  const result = await runProfileMergeAndVersion(harness.input);

  expect(result.mergeResults[0]).toMatchObject({ mergeStrategy: "llm", mergePolicyVersion: "llm-profile-merge.phase6.v2" });
  expect(harness.provider.calls).toBe(1);
  expect(harness.savedDocument?.dialogueStyleProfile.expressionPatterns).toHaveLength(1);
  // B6a dialogue_style tier: merge_into discards revisedSummary and only absorbs the observation's
  // evidence quote into examples (this deliberately replaces the pre-B6a summary-overwrite assertion).
  expect(harness.savedDocument?.dialogueStyleProfile.tonePatterns[0]?.summary).toBe("Prefers concise, direct answers.");
  expect(harness.savedDocument?.dialogueStyleProfile.tonePatterns[0]?.examples).toContain("A direct sample");
  expect(harness.savedDocument?.dialogueStyleProfile.summary).toBe("Concise and direct, also under pressure.");
  expect(harness.mergeTraces[0]).toMatchObject({ parseStatus: "parsed", targetRoleId: "role_target" });
  expect(harness.mergeSummaries[0]).toMatchObject({ mergeStrategy: "llm" });
});

// Verifies all-duplicate decisions produce completed_no_delta without saving a new version.
test("llm merge with only duplicate decisions completes with no delta and no version save", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_dup")],
    previousDocument: previousDocumentWithTonePattern(),
    modelOutput: {
      decisions: [{ observationRecordId: "observation_dup", action: "duplicate", subsection: "tonePatterns", targetItemId: "profile_pattern_existing" }]
    }
  });

  const result = await runProfileMergeAndVersion(harness.input);

  expect(result.mergeResults[0]).toMatchObject({ completedNoDelta: true, mergeStrategy: "llm" });
  expect(harness.saveCalls).toBe(0);
  expect(harness.noDeltaCalls).toBe(1);
});

// Verifies an unknown targetItemId degrades that observation to the deterministic path with a warning.
test("llm merge degrades a decision with unknown targetItemId and still applies the observation", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_bad_target")],
    modelOutput: {
      decisions: [
        { observationRecordId: "observation_bad_target", action: "merge_into", subsection: "tonePatterns", targetItemId: "profile_pattern_missing", revisedSummary: "combined" }
      ]
    }
  });

  const result = await runProfileMergeAndVersion(harness.input);

  expect(result.mergeResults[0]?.mergeStrategy).toBe("llm");
  expect(result.mergeResults[0]?.warnings.join(" ")).toContain("target item profile_pattern_missing was not found");
  expect(harness.savedDocument?.dialogueStyleProfile.tonePatterns).toHaveLength(1);
});

// Verifies provider failure falls back to deterministic merge while completing the run.
test("llm merge falls back to deterministic merge when the provider fails", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_1")],
    providerError: new ProfileMergeProviderError("Provider request failed with HTTP 500.")
  });

  const result = await runProfileMergeAndVersion(harness.input);

  expect(result.mergeResults[0]).toMatchObject({
    mergeStrategy: "deterministic_fallback",
    mergePolicyVersion: "deterministic-profile-merge.phase6.v2"
  });
  expect(result.mergeResults[0]?.fallbackReason).toContain("provider_error");
  expect(harness.mergeTraces[0]).toMatchObject({ parseStatus: "failed" });
  expect(harness.savedDocument?.dialogueStyleProfile.tonePatterns).toHaveLength(1);
});

// Verifies schema-invalid model output falls back and records a rejected provider trace.
test("llm merge falls back when model output fails contract parsing", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_1")],
    rawModelJson: { decisions: [{ observationRecordId: "observation_1", action: "rewrite_document", subsection: "tonePatterns" }] }
  });

  const result = await runProfileMergeAndVersion(harness.input);

  expect(result.mergeResults[0]?.mergeStrategy).toBe("deterministic_fallback");
  expect(result.mergeResults[0]?.fallbackReason).toContain("schema_rejected");
  expect(harness.mergeTraces[0]).toMatchObject({ parseStatus: "rejected" });
});

// Verifies redelivery replays persisted decisions without another provider call and keeps the hash stable.
test("llm merge replays persisted decisions on redelivery without calling the provider again", async () => {
  const firstRun = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_add")],
    modelOutput: { decisions: [{ observationRecordId: "observation_add", action: "add", subsection: "tonePatterns" }] }
  });
  const firstResult = await runProfileMergeAndVersion(firstRun.input);
  const persistedMergeSummary = firstRun.mergeSummaries[0];

  const replayRun = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_add")],
    modelOutput: { decisions: [] },
    mergeStepOutputSummary: { targetRoleId: "role_target", mergeSummary: persistedMergeSummary }
  });
  const replayResult = await runProfileMergeAndVersion(replayRun.input);

  expect(replayRun.provider.calls).toBe(0);
  expect(replayResult.mergeResults[0]?.documentCandidateHash).toBe(firstResult.mergeResults[0]?.documentCandidateHash);
  expect(replayResult.mergeResults[0]?.mergeStrategy).toBe("llm");
});

// Verifies a topicKeyHint add lands in a NEW pending entry of the SAME topic (v12 file-style append,
// ADR-019): the old entry is never rewritten, entries grow from 1 to 2, the new entry takes the next
// import ordinal, and currentSummary carries this build's deterministic 本次构建新增 note.
test("llm merge routes a topicKeyHint add into a new pending entry of the existing topic", async () => {
  const previousDocument = previousDocumentWithTonePattern();
  previousDocument.topicMemories.push({
    topicKey: "项目节奏",
    normalizedTopic: "项目节奏",
    currentSummary: "本次构建新增 1 条立场偏好、0 条进行中话题。（累计 1 段构建记录）",
    entries: [
      {
        entryId: "topic_entry_prev",
        importOrdinal: 1,
        sourceDocumentIds: ["source_prev"],
        summary: "本次构建新增 1 条立场偏好、0 条进行中话题。",
        stanceOrPreference: [{ patternId: "profile_pattern_topic", summary: "Prefers biweekly cadence." }],
        ongoingThreads: []
      }
    ]
  });
  const harness = createLlmHarness({
    acceptedObservations: [topicObservation("observation_topic")],
    previousDocument,
    modelOutput: {
      decisions: [{ observationRecordId: "observation_topic", action: "add", subsection: "stanceOrPreference", topicKeyHint: "项目节奏" }]
    }
  });

  await runProfileMergeAndVersion(harness.input);

  const topic = harness.savedDocument?.topicMemories[0];
  expect(harness.savedDocument?.topicMemories).toHaveLength(1);
  // Old entry stays byte-identical; the build's stance add lands in a new layered entry at ordinal 2.
  expect(topic?.entries).toHaveLength(2);
  expect(topic?.entries[0]).toMatchObject({ entryId: "topic_entry_prev", importOrdinal: 1 });
  expect(topic?.entries[0]?.stanceOrPreference).toHaveLength(1);
  expect(topic?.entries[1]?.importOrdinal).toBe(2);
  expect(topic?.entries[1]?.stanceOrPreference).toHaveLength(1);
  expect(topic?.currentSummary).toContain("本次构建新增 1 条立场偏好");
});

// Verifies merge_profile_patch is marked running before the first provider call, and retention_cleanup
// is marked running on a fresh run that actually performs cleanup.
test("merge marks merge_profile_patch and retention_cleanup running before doing real work", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_1")],
    previousDocument: previousDocumentWithTonePattern(),
    modelOutput: {
      decisions: [{ observationRecordId: "observation_1", action: "duplicate", subsection: "tonePatterns", targetItemId: "profile_pattern_existing" }]
    }
  });

  await runProfileMergeAndVersion(harness.input);

  expect(harness.stepRunningCalls).toContain("merge_profile_patch");
  expect(harness.stepRunningCalls).toContain("retention_cleanup");
  expect(harness.stepRunningCalls).toContain("write_trace");
  const mergeRunningIndex = harness.callOrder.indexOf("running:merge_profile_patch");
  const providerCallIndex = harness.callOrder.indexOf("provider_call");
  expect(mergeRunningIndex).toBeGreaterThanOrEqual(0);
  expect(providerCallIndex).toBeGreaterThan(mergeRunningIndex);
});

// Verifies merge does not mark merge_profile_patch running when replaying an already-succeeded save step.
test("merge does not mark merge_profile_patch running when the save step already succeeded", async () => {
  const stepRunningCalls: string[] = [];
  const repository = {
    getProfileBuildRun: async () => buildRun(),
    getProfileBuildStep: async (input: { stepName: string }) => {
      if (input.stepName === "save_persona_version") {
        return { status: "succeeded", outputSummary: {} };
      }
      return undefined;
    },
    markProfileBuildStepRunning: async (input: { stepName: string }) => {
      stepRunningCalls.push(input.stepName);
      return undefined;
    },
    finalizeProfileBuildRunCompleted: async () => ({ run: { status: "completed" } }),
    cleanupSourceRetentionAfterMerge: async () => ({
      workspaceId: "workspace_1",
      profileBuildRunId: "profile_build_run_1",
      discardedSourceDocumentIds: [],
      redactedCanonicalMessageCount: 0
    }),
    finalizeProfileBuildTrace: async () => ({ profileBuildRunId: "profile_build_run_1" })
  } as unknown as ProfileBuildRepository;

  await runProfileMergeAndVersion({
    repository,
    workspaceId: "workspace_1",
    profileBuildRunId: "profile_build_run_1"
  });

  expect(stepRunningCalls).not.toContain("merge_profile_patch");
  expect(stepRunningCalls).toContain("retention_cleanup");
  expect(stepRunningCalls).toContain("write_trace");
});

// Verifies retention cleanup does not mark running again when a persisted retention result is replayed.
test("retention cleanup does not mark running when a persisted result is replayed", async () => {
  const stepRunningCalls: string[] = [];
  const repository = {
    getProfileBuildRun: async () => buildRun(),
    getProfileBuildStep: async (input: { stepName: string }) => {
      if (input.stepName === "save_persona_version") {
        return { status: "succeeded", outputSummary: {} };
      }
      if (input.stepName === "retention_cleanup") {
        return { status: "succeeded", outputSummary: { discardedSourceDocumentIds: [], redactedCanonicalMessageCount: 0 } };
      }
      return undefined;
    },
    markProfileBuildStepRunning: async (input: { stepName: string }) => {
      stepRunningCalls.push(input.stepName);
      return undefined;
    },
    finalizeProfileBuildRunCompleted: async () => ({ run: { status: "completed" } }),
    finalizeProfileBuildTrace: async () => ({ profileBuildRunId: "profile_build_run_1" })
  } as unknown as ProfileBuildRepository;

  await runProfileMergeAndVersion({
    repository,
    workspaceId: "workspace_1",
    profileBuildRunId: "profile_build_run_1"
  });

  expect(stepRunningCalls).not.toContain("retention_cleanup");
  expect(stepRunningCalls).toContain("write_trace");
});

// Verifies a writable relationship decision aimed at an old committed entry is deterministically
// downgraded to keep-existing (旧 entry 永不改写) and leaves relationship memory byte-identical.
test("llm merge downgrades a writable relationship decision against an old entry and keeps no delta", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [relationshipObservationWith("observation_rel", "Target now distrusts Context.")],
    previousDocument: previousDocumentWithRelationshipEntry(),
    modelOutput: {
      decisions: [
        {
          observationRecordId: "observation_rel",
          action: "conflict_replace",
          subsection: "interactionPatterns",
          targetItemId: "profile_pattern_rel_existing",
          revisedSummary: "Rewrites the old rapport."
        }
      ]
    }
  });

  const result = await runProfileMergeAndVersion(harness.input);

  expect(result.mergeResults[0]?.completedNoDelta).toBe(true);
  expect(harness.saveCalls).toBe(0);
  expect(result.mergeResults[0]?.warnings.join(" ")).toContain("旧 entry 永不改写");
  expect(result.mergeResults[0]?.warnings.join(" ")).toContain("relationship_entry_prev");
});

// Verifies a build whose only relationship decision is a duplicate leaves relationship memory unchanged
// and completes with no delta (the ≥1-add gate: no add lands, so no pending entry is committed).
test("llm merge with only a duplicate relationship decision leaves relationship memory unchanged with no delta", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [relationshipObservationWith("observation_rel_dup", "Target keeps rapport with Context.")],
    previousDocument: previousDocumentWithRelationshipEntry(),
    modelOutput: {
      decisions: [
        { observationRecordId: "observation_rel_dup", action: "duplicate", subsection: "interactionPatterns", targetItemId: "profile_pattern_rel_existing" }
      ]
    }
  });

  const result = await runProfileMergeAndVersion(harness.input);

  expect(result.mergeResults[0]?.completedNoDelta).toBe(true);
  expect(result.mergeResults[0]?.changedSections).toEqual([]);
  expect(harness.saveCalls).toBe(0);
  expect(harness.noDeltaCalls).toBe(1);
});

// Verifies a relationship add builds this build's pending entry (importOrdinal 1) and replays to an
// identical document hash without another provider call — entryId is a pure function of run + counterpart.
test("llm relationship add replays to an identical document hash with the entry present", async () => {
  const firstRun = createLlmHarness({
    acceptedObservations: [relationshipObservationWith("observation_rel_add", "Target coordinates plans with Context.")],
    modelOutput: { decisions: [{ observationRecordId: "observation_rel_add", action: "add", subsection: "interactionPatterns" }] }
  });
  const firstResult = await runProfileMergeAndVersion(firstRun.input);
  const persistedMergeSummary = firstRun.mergeSummaries[0];

  expect(firstRun.savedDocument?.relationshipMemories[0]?.entries).toHaveLength(1);
  expect(firstRun.savedDocument?.relationshipMemories[0]?.entries[0]?.importOrdinal).toBe(1);

  const replayRun = createLlmHarness({
    acceptedObservations: [relationshipObservationWith("observation_rel_add", "Target coordinates plans with Context.")],
    modelOutput: { decisions: [] },
    mergeStepOutputSummary: { targetRoleId: "role_target", mergeSummary: persistedMergeSummary }
  });
  const replayResult = await runProfileMergeAndVersion(replayRun.input);

  expect(replayRun.provider.calls).toBe(0);
  expect(replayResult.mergeResults[0]?.documentCandidateHash).toBe(firstResult.mergeResults[0]?.documentCandidateHash);
});

// Verifies a relationship add over a previous document with one entry assigns importOrdinal 2 (previous
// max + 1) as a new layered entry, never rewriting the old one.
test("llm relationship add over an existing entry assigns the next import ordinal", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [relationshipObservationWith("observation_rel_add2", "Target now co-plans releases with Context.")],
    previousDocument: previousDocumentWithRelationshipEntry("Old established rapport."),
    modelOutput: { decisions: [{ observationRecordId: "observation_rel_add2", action: "add", subsection: "interactionPatterns" }] }
  });

  await runProfileMergeAndVersion(harness.input);

  const entries = harness.savedDocument?.relationshipMemories[0]?.entries ?? [];
  expect(entries).toHaveLength(2);
  expect(entries[1]?.importOrdinal).toBe(2);
});

// Verifies role_profile revisions apply up to the per-build cap of 5 and the overflow revision (largest
// observationRecordId in sort order) is downgraded to keep-existing with a cap warning.
test("llm role_profile revisions apply up to the per-build cap and downgrade the overflow", async () => {
  const ids = [1, 2, 3, 4, 5, 6];
  const harness = createLlmHarness({
    acceptedObservations: ids.map((n) => roleProfileObservation(`observation_role_${padId(n)}`)),
    previousDocument: previousDocumentWithIdentityFacts(6),
    modelOutput: {
      decisions: ids.map((n) => ({
        observationRecordId: `observation_role_${padId(n)}`,
        action: "conflict_replace" as const,
        subsection: "identityFacts" as const,
        targetItemId: `profile_fact_${padId(n)}`,
        revisedSummary: `Revised identity ${n}.`
      }))
    }
  });

  const result = await runProfileMergeAndVersion(harness.input);

  const facts = harness.savedDocument?.roleProfile.identityFacts ?? [];
  expect(facts.filter((fact) => fact.statement.startsWith("Revised identity"))).toHaveLength(5);
  expect(facts.find((fact) => fact.factId === "profile_fact_06")?.statement).toBe("Original identity 6.");
  expect(result.mergeResults[0]?.warnings.join(" ")).toContain("observation_role_06");
  expect(result.mergeResults[0]?.warnings.join(" ")).toContain("over per-build revision cap 5");
});

// Verifies deterministic text-level dedup: two adds with normalized-equal statements collapse to one item.
test("llm merge deduplicates a normalized-equal fact statement into a single item", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [
      roleProfileObservation("observation_role_a", "Prefers Concise  Answers."),
      roleProfileObservation("observation_role_b", "prefers concise answers.")
    ],
    modelOutput: {
      decisions: [
        { observationRecordId: "observation_role_a", action: "add", subsection: "identityFacts" },
        { observationRecordId: "observation_role_b", action: "add", subsection: "identityFacts" }
      ]
    }
  });

  await runProfileMergeAndVersion(harness.input);

  expect(harness.savedDocument?.roleProfile.identityFacts).toHaveLength(1);
});

// 094 S1: a truncation (provider status=incomplete) on the first attempt escalates the second attempt's
// max_output_tokens so it is not a byte-identical replay; the escalated attempt then succeeds as llm.
test("llm merge escalates max_output_tokens on the second attempt after a truncation", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_add")],
    modelOutput: { decisions: [{ observationRecordId: "observation_add", action: "add", subsection: "tonePatterns" }] },
    providerErrors: [new ProfileMergeProviderError("Provider response status was 'incomplete'.", { providerStatus: "incomplete", truncated: true })]
  });

  const result = await runProfileMergeAndVersion(harness.input);

  expect(harness.provider.calls).toBe(2);
  expect(harness.providerRequests[0]?.maxOutputTokens).toBeUndefined();
  expect(harness.providerRequests[1]?.maxOutputTokens).toBe(truncationRetryMaxOutputTokens);
  expect(result.mergeResults[0]?.mergeStrategy).toBe("llm");
});

// 094 S1: a non-truncation provider error retries with unchanged params (no budget escalation).
test("llm merge retries a non-truncation provider error with unchanged max_output_tokens", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_add")],
    modelOutput: { decisions: [{ observationRecordId: "observation_add", action: "add", subsection: "tonePatterns" }] },
    providerErrors: [new ProfileMergeProviderError("Provider request failed with HTTP 500.")]
  });

  const result = await runProfileMergeAndVersion(harness.input);

  expect(harness.provider.calls).toBe(2);
  expect(harness.providerRequests[0]?.maxOutputTokens).toBeUndefined();
  expect(harness.providerRequests[1]?.maxOutputTokens).toBeUndefined();
  expect(result.mergeResults[0]?.mergeStrategy).toBe("llm");
});

// 094 R6 aggregate rule: a target that produced a real commit finalizes the run as completed via the
// aggregate completed write, never through the no-delta path.
test("merge finalizes a committed run via finalizeProfileBuildRunCompleted, not completeProfileBuildNoDelta", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_add")],
    modelOutput: { decisions: [{ observationRecordId: "observation_add", action: "add", subsection: "tonePatterns" }] }
  });

  await runProfileMergeAndVersion(harness.input);

  expect(harness.saveCalls).toBe(1);
  expect(harness.completedFinalizeCalls).toBe(1);
  expect(harness.noDeltaCalls).toBe(0);
});

// 094 R6 aggregate rule: an all-no-delta run finalizes through completeProfileBuildNoDelta only.
test("merge finalizes an all-no-delta run via completeProfileBuildNoDelta only", async () => {
  const harness = createLlmHarness({
    acceptedObservations: [dialogueObservation("observation_dup")],
    previousDocument: previousDocumentWithTonePattern(),
    modelOutput: {
      decisions: [{ observationRecordId: "observation_dup", action: "duplicate", subsection: "tonePatterns", targetItemId: "profile_pattern_existing" }]
    }
  });

  await runProfileMergeAndVersion(harness.input);

  expect(harness.saveCalls).toBe(0);
  expect(harness.noDeltaCalls).toBe(1);
  expect(harness.completedFinalizeCalls).toBe(0);
});

interface LlmHarnessOptions {
  acceptedObservations: ProfileCandidateObservationView[];
  previousDocument?: PersonaDocument;
  modelOutput?: ProfileMergeModelOutput;
  rawModelJson?: unknown;
  providerError?: Error;
  // Per-attempt provider errors (094 S1): index i throws on attempt i+1, then a later attempt succeeds.
  providerErrors?: Error[];
  mergeStepOutputSummary?: Record<string, unknown>;
}

interface LlmHarness {
  input: Parameters<typeof runProfileMergeAndVersion>[0];
  provider: { calls: number };
  mergeTraces: Array<Record<string, unknown>>;
  mergeSummaries: Array<Record<string, unknown>>;
  providerRequests: ProfileMergeProviderRequest[];
  savedDocument?: PersonaDocument;
  saveCalls: number;
  noDeltaCalls: number;
  completedFinalizeCalls: number;
  stepRunningCalls: string[];
  callOrder: string[];
}

// Creates a fake-repository harness for LLM merge runs with the provider mocked at the boundary.
function createLlmHarness(options: LlmHarnessOptions): LlmHarness {
  const providerState = { calls: 0 };
  const harness: LlmHarness = {
    provider: providerState,
    mergeTraces: [],
    mergeSummaries: [],
    providerRequests: [],
    saveCalls: 0,
    noDeltaCalls: 0,
    completedFinalizeCalls: 0,
    stepRunningCalls: [],
    callOrder: []
  } as unknown as LlmHarness;
  const run = buildRun();
  const repository = {
    getProfileBuildRun: async () => run,
    getProfileBuildStep: async (input: { stepName: string }) => {
      if (input.stepName === "merge_profile_patch" && options.mergeStepOutputSummary !== undefined) {
        return { status: "succeeded", outputSummary: options.mergeStepOutputSummary };
      }
      return undefined;
    },
    markProfileBuildStepRunning: async (input: { stepName: string }) => {
      harness.stepRunningCalls.push(input.stepName);
      harness.callOrder.push(`running:${input.stepName}`);
      return undefined;
    },
    getProfileMergeInput: async () =>
      ({
        acceptedObservations: options.acceptedObservations,
        counterpartCandidates: [{ roleId: "role_context", labels: ["Context", "Speaker B"] }],
        ...(options.previousDocument === undefined ? {} : { previousDocument: options.previousDocument }),
        rejectedObservationCount: 0,
        run,
        targetRoleId: "role_target",
        totalObservationCount: options.acceptedObservations.length
      }) as ProfileMergeTargetInput,
    recordProfileMergeProviderTrace: async (input: Record<string, unknown>) => {
      harness.mergeTraces.push(input);
      return { providerTrace: { id: "provider_trace_merge_1" } };
    },
    markProfileBuildMergeSucceeded: async (input: { mergeSummary: Record<string, unknown> }) => {
      harness.mergeSummaries.push(input.mergeSummary);
      return undefined;
    },
    completeProfileBuildNoDelta: async () => {
      harness.noDeltaCalls += 1;
      return undefined;
    },
    finalizeProfileBuildRunCompleted: async () => {
      harness.completedFinalizeCalls += 1;
      return { run };
    },
    savePersonaVersion: async (input: { personaDocument: PersonaDocument }) => {
      harness.saveCalls += 1;
      harness.savedDocument = input.personaDocument;
      return { status: "completed", commit: { id: "persona_commit_llm" }, documentHash: undefined };
    },
    cleanupSourceRetentionAfterMerge: async () => ({
      workspaceId: "workspace_1",
      profileBuildRunId: "profile_build_run_1",
      discardedSourceDocumentIds: [],
      redactedCanonicalMessageCount: 0
    }),
    finalizeProfileBuildTrace: async () => ({ profileBuildRunId: "profile_build_run_1" })
  } as unknown as ProfileBuildRepository;
  const provider: ProfileMergeProvider = {
    generateProfileMergeDecisions: vi.fn(async (request: ProfileMergeProviderRequest) => {
      providerState.calls += 1;
      harness.providerRequests.push(request);
      harness.callOrder.push("provider_call");
      if (options.providerError !== undefined) {
        throw options.providerError;
      }
      const attemptError = options.providerErrors?.[providerState.calls - 1];
      if (attemptError !== undefined) {
        throw attemptError;
      }
      return {
        responseId: "resp_merge_1",
        modelRef: "endpoint_merge",
        parsedJson: options.rawModelJson ?? options.modelOutput ?? { decisions: [] },
        outputTextLength: 64,
        redactedResponse: { responseId: "resp_merge_1", status: "completed", outputTextLength: 64 },
        latencyMs: 20
      };
    })
  };

  harness.input = {
    repository,
    workspaceId: "workspace_1",
    profileBuildRunId: "profile_build_run_1",
    provider,
    runtime: "llm"
  };

  return harness;
}

// Builds a representative running profile build run record.
function buildRun() {
  return {
    id: "profile_build_run_1",
    workspaceId: "workspace_1",
    sourceDocumentIds: ["source_1"],
    targetRoleIds: ["role_target"],
    contextRoleIds: ["role_context"],
    otherRoleIds: [],
    status: "running",
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1",
    resultSummary: {},
    warnings: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

// Builds a previous PersonaDocument with one existing tone pattern for merge_into and duplicate cases.
function previousDocumentWithTonePattern(): PersonaDocument {
  return {
    workspaceId: "workspace_1",
    targetRoleId: "role_target",
    personaCommitId: "persona_commit_previous",
    roleProfile: {
      summary: "No verified role profile observations yet.",
      identityFacts: [],
      valuesAndMotivations: [],
      preferencesAndBoundaries: []
    },
    dialogueStyleProfile: {
      summary: "1 verified dialogue style observation(s).",
      tonePatterns: [{ patternId: "profile_pattern_existing", summary: "Prefers concise, direct answers.", examples: ["short reply"] }],
      expressionPatterns: [],
      repairAndBoundaryPatterns: []
    },
    decisionActionProfile: {
      currentSummary: "尚无决策记录。",
      records: []
    },
    relationshipMemories: [],
    topicMemories: []
  };
}

// Builds a representative accepted dialogue style observation.
function dialogueObservation(observationRecordId: string, claim = "Speaks in short direct sentences."): ProfileCandidateObservationView {
  return {
    observationRecordId,
    workspaceId: "workspace_1",
    profileBuildRunId: "profile_build_run_1",
    targetRoleId: "role_target",
    section: "dialogue_style",
    claim,
    scope: { scopeHint: {} },
    verification: {
      validationStatus: "accepted",
      evidenceRefIds: ["evidence_1"],
      evidenceRefs: [
        {
          evidenceRefId: "evidence_1",
          sourceDocumentId: "source_1",
          canonicalMessageId: "message_1",
          sourceMessageId: "m1",
          speakerRoleId: "role_target",
          quote: "A direct sample",
          quoteMatchStatus: "exact",
          evidenceRole: "support",
          createdAt: "2026-07-03T00:00:00.000Z"
        }
      ]
    },
    createdAt: "2026-07-03T00:00:00.000Z"
  };
}

// Builds a representative accepted topic observation with a Chinese topic label.
function topicObservation(observationRecordId: string): ProfileCandidateObservationView {
  return {
    ...dialogueObservation(observationRecordId, "Prefers a steady project cadence."),
    section: "topic_memory",
    scope: { scopeHint: { topicLabel: "项目节奏" } }
  };
}

// Builds a v2 previous document carrying one committed relationship entry for role_context so writable,
// duplicate, and next-ordinal cases have an old entry to target.
function previousDocumentWithRelationshipEntry(patternSummary = "Old established rapport."): PersonaDocument {
  return {
    workspaceId: "workspace_1",
    targetRoleId: "role_target",
    personaCommitId: "persona_commit_previous",
    roleProfile: { summary: "No verified role profile observations yet.", identityFacts: [], valuesAndMotivations: [], preferencesAndBoundaries: [] },
    dialogueStyleProfile: { summary: "No verified dialogue style observations yet.", tonePatterns: [], expressionPatterns: [], repairAndBoundaryPatterns: [] },
    decisionActionProfile: {
      currentSummary: "尚无决策记录。",
      records: []
    },
    relationshipMemories: [
      {
        counterpartRoleId: "role_context",
        currentSummary: "本次构建新增 0 条事实、1 条互动模式、0 条边界。（累计 1 段构建记录）",
        entries: [
          {
            entryId: "relationship_entry_prev",
            importOrdinal: 1,
            sourceDocumentIds: ["source_prev"],
            summary: "本次构建新增 0 条事实、1 条互动模式、0 条边界。",
            knownFactsAboutCounterpart: [],
            interactionPatterns: [{ patternId: "profile_pattern_rel_existing", summary: patternSummary, examples: ["prior sample"] }],
            relationshipBoundaries: []
          }
        ]
      }
    ],
    topicMemories: []
  };
}

// Builds a v2 previous document with a run of numbered identity facts for the revision-cap case.
function previousDocumentWithIdentityFacts(count: number): PersonaDocument {
  const identityFacts = Array.from({ length: count }, (_value, index) => {
    const ordinal = index + 1;
    return { factId: `profile_fact_${padId(ordinal)}`, statement: `Original identity ${ordinal}.` };
  });
  return {
    workspaceId: "workspace_1",
    targetRoleId: "role_target",
    personaCommitId: "persona_commit_previous",
    roleProfile: { summary: `${count} verified role profile observation(s).`, identityFacts, valuesAndMotivations: [], preferencesAndBoundaries: [] },
    dialogueStyleProfile: { summary: "No verified dialogue style observations yet.", tonePatterns: [], expressionPatterns: [], repairAndBoundaryPatterns: [] },
    decisionActionProfile: {
      currentSummary: "尚无决策记录。",
      records: []
    },
    relationshipMemories: [],
    topicMemories: []
  };
}

// Builds a representative accepted role_profile observation for cap and dedup cases.
function roleProfileObservation(observationRecordId: string, claim = "Role identity claim."): ProfileCandidateObservationView {
  return { ...dialogueObservation(observationRecordId, claim), section: "role_profile" };
}

// Builds a relationship observation with an explicit id and claim, keeping the Speaker B scope counterpart.
function relationshipObservationWith(observationRecordId: string, claim: string): ProfileCandidateObservationView {
  return { ...relationshipObservation(), observationRecordId, claim };
}

// Left-pads small ordinals so observation and item ids sort in numeric order.
function padId(ordinal: number): string {
  return ordinal < 10 ? `0${ordinal}` : `${ordinal}`;
}

// Builds a representative accepted relationship observation with target-speaker support evidence only.
function relationshipObservation(): ProfileCandidateObservationView {
  return {
    observationRecordId: "observation_1",
    workspaceId: "workspace_1",
    profileBuildRunId: "profile_build_run_1",
    targetRoleId: "role_target",
    section: "relationship_memory",
    claim: "Target builds trust with Context.",
    scope: {
      scopeHint: {
        counterpartSpeakerLabel: "Speaker B",
        topicLabel: "Trust"
      }
    },
    verification: {
      validationStatus: "accepted",
      evidenceRefIds: ["evidence_1"],
      evidenceRefs: [
        {
          evidenceRefId: "evidence_1",
          sourceDocumentId: "source_1",
          canonicalMessageId: "message_1",
          sourceMessageId: "m1",
          speakerRoleId: "role_target",
          quote: "A sample",
          quoteMatchStatus: "exact",
          evidenceRole: "support",
          createdAt: "2026-07-03T00:00:00.000Z"
        }
      ]
    },
    createdAt: "2026-07-03T00:00:00.000Z"
  };
}
