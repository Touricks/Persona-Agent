// Unit tests for the B4 per-section extraction service: fail-fast ordering, bounded domain retry,
// emit-contract enforcement (XOR + noEvidenceReason + section echo), redaction, replay idempotency,
// the section-failure audit actions, and the B5 langchain branch (agentic happy path, capability
// fallback, transport mapping, verifier parity). Only true boundaries are faked (provider/model +
// repository I/O).
import { expect, test } from "vitest";
import { buildVerificationContext, verifyCandidateObservation, type ProfileBuildRepository } from "@persona-memory/db";
import type { ProfileBuildLangChainModel } from "@persona-memory/deepagent-runtime";
import { WorkerFinalInvariantError, WorkerProviderError, resolveSectionFailureAction } from "./errors";
import {
  buildSectionDryRunVerifier,
  hasFailedSection,
  loadProfileBuildSectionConcurrency,
  runProfileSectionExtraction
} from "./profile-section-extraction-service";
import type { ProfileExtractionProvider, ProfileExtractionProviderResponse } from "./profile-extraction-provider";

interface FakeRepositoryState {
  steps: Map<string, { status: string; outputSummary: Record<string, unknown> }>;
  recorded: Array<Record<string, unknown>>;
  verified: Array<Record<string, unknown>>;
  rollups: Array<Record<string, unknown>>;
  verifyAggregates: Array<Record<string, unknown>>;
}

// Builds an in-memory fake of the repository boundary capturing every per-section persistence call.
function buildFakeRepository(): { repository: ProfileBuildRepository; state: FakeRepositoryState } {
  const state: FakeRepositoryState = { steps: new Map(), recorded: [], verified: [], rollups: [], verifyAggregates: [] };
  const repository = {
    async prepareProfileExtractionInput() {
      return {
        run: {
          id: "run_1",
          sourceDocumentIds: ["doc_a"],
          policyVersion: "persona-memory-v10-p0",
          promptVersion: "profile-extract-section-v1"
        },
        requestHash: "hash_run",
        messages: [
          {
            id: "cm_1",
            sourceDocumentId: "doc_a",
            sourceMessageId: "m1",
            orderIndex: 0,
            sourceSpeakerLabel: "Alice",
            text: "我更看重长期主义，先跑个小实验再决定。",
            sourceSpan: {},
            timestamp: null
          }
        ],
        speakerBindings: [],
        targetRoles: [{ id: "role_1", displayName: "Alice", profileClass: "target" }]
      };
    },
    async ensureSectionExtractionSteps() {
      return [];
    },
    async markProfileBuildStepRunning() {
      return undefined;
    },
    async getProfileBuildStep(input: { stepName: string }) {
      return state.steps.get(input.stepName);
    },
    async recordProfileSectionExtractionResult(input: Record<string, unknown>) {
      state.recorded.push(input);
      const outputSummary = {
        sectionStatus: input.sectionStatus,
        observationCount: input.observationCount,
        warningCount: input.warningCount,
        ...(input.noEvidenceReason === undefined ? {} : { noEvidenceReason: input.noEvidenceReason })
      };
      const status = input.sectionStatus === "extracted" || input.sectionStatus === "empty_no_evidence" ? "succeeded" : "failed";
      state.steps.set(`extract_profile_patch:${String(input.section)}`, { status, outputSummary });
      return {
        step: { outputSummary },
        workflowToolCalls: [],
        providerTrace: input.providerTrace === undefined ? undefined : { id: `trace_${String(input.section)}` }
      };
    },
    async verifyProfileSectionCandidates(input: Record<string, unknown>) {
      state.verified.push(input);
      const signalSet = input.signalSet as { signals: Array<{ observations: unknown[] }> };
      const total = signalSet.signals.reduce((sum, signal) => sum + signal.observations.length, 0);
      return { section: input.section, acceptedCount: total, rejectedCount: 0, warningCount: 0, candidateDetail: { summaries: [] } };
    },
    async markSectionExtractionRollupCompleted(input: Record<string, unknown>) {
      state.rollups.push(input);
      return { step: { outputSummary: {} }, workflowToolCall: {} };
    },
    async markVerifyCandidateSignalsSucceeded(input: Record<string, unknown>) {
      state.verifyAggregates.push(input);
      return { step: { outputSummary: {} }, workflowToolCall: {} };
    }
  } as unknown as ProfileBuildRepository;

  return { repository, state };
}

type SectionResponder = (section: string, attempt: number) => ProfileExtractionProviderResponse | Error;

// Builds a fake provider that answers per section (detected from the appended guidance) per attempt.
function buildFakeProvider(responder: SectionResponder): {
  provider: ProfileExtractionProvider;
  calls: Array<{ section: string; providerInput: Record<string, unknown>; maxOutputTokens?: number; reasoningEffort?: string }>;
} {
  const calls: Array<{ section: string; providerInput: Record<string, unknown>; maxOutputTokens?: number; reasoningEffort?: string }> = [];
  const attemptsPerSection = new Map<string, number>();
  const provider: ProfileExtractionProvider = {
    async generateProfileExtraction(request) {
      const guidance = String((request.providerInput as Record<string, unknown>).sectionGuidance ?? "");
      const section = /Section = (\w+)/.exec(guidance)?.[1] ?? "unknown";
      const attempt = (attemptsPerSection.get(section) ?? 0) + 1;
      attemptsPerSection.set(section, attempt);
      calls.push({
        section,
        providerInput: request.providerInput,
        ...(request.maxOutputTokens === undefined ? {} : { maxOutputTokens: request.maxOutputTokens }),
        ...(request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort })
      });
      const outcome = responder(section, attempt);
      if (outcome instanceof Error) {
        throw outcome;
      }

      return outcome;
    }
  };

  return { provider, calls };
}

// Builds a parsed-emit provider response echoing the pinned section.
function emitResponse(section: string, body: Record<string, unknown>): ProfileExtractionProviderResponse {
  return {
    responseId: `resp_${section}`,
    modelRef: "endpoint_test",
    parsedJson: { section, ...body },
    outputTextLength: 64,
    redactedResponse: { responseId: `resp_${section}`, status: "completed", outputTextLength: 64 },
    tokenUsage: { input_tokens: 10, output_tokens: 5 },
    latencyMs: 20
  };
}

const allSections = ["role_profile", "dialogue_style", "decision_action", "relationship_memory", "topic_memory"];

// Builds a canonical one-signal emit body.
function signalsBody(): Record<string, unknown> {
  return {
    signals: [
      {
        targetRoleHint: "Alice",
        observations: [{ claim: "Alice 采用先实验后决策的方式。", evidencePointers: [{ messageId: "src1:m1", quote: "先跑个小实验再决定" }] }]
      }
    ]
  };
}

test("happy path: all five sections extract concurrently, verify follows each emit", async () => {
  const { repository, state } = buildFakeRepository();
  const { provider, calls } = buildFakeProvider((section) => emitResponse(section, signalsBody()));

  const result = await runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1" });

  // 092 slice 1: all five domains run in one concurrency pool, so assert the set — not the order.
  expect(new Set(calls.map((call) => call.section))).toEqual(new Set(allSections));
  expect(calls).toHaveLength(5);
  expect(result.totalProviderCallCount).toBe(5);
  expect(Object.values(result.sectionStatuses)).toEqual(["extracted", "extracted", "extracted", "extracted", "extracted"]);
  const roleCall = calls.find((call) => call.section === "role_profile");
  // Cache-prefix layout: messages lead the payload and section guidance is the final key.
  const keys = Object.keys(roleCall?.providerInput ?? {});
  expect(keys[0]).toBe("messages");
  expect(keys[keys.length - 1]).toBe("sectionGuidance");
  // Per-section budgets come from the registered agent config (16384 / medium for role_profile after 087 D4).
  expect(roleCall?.maxOutputTokens).toBe(16384);
  expect(roleCall?.reasoningEffort).toBe("medium");
  // Verification receives the loop-pinned section and the preserved targetRoleHint.
  expect(state.verified).toHaveLength(5);
  const verifiedRole = state.verified.find((entry) => entry.section === "role_profile") as { signalSet: { signals: Array<Record<string, unknown>> } };
  expect(verifiedRole.signalSet.signals[0]).toMatchObject({ targetRoleHint: "Alice", section: "role_profile" });
  expect(state.rollups).toHaveLength(1);
  expect(state.verifyAggregates).toHaveLength(1);
});

test("non-core schema failure retries once in-delivery then lands failed_validation without failing the run", async () => {
  const { repository, state } = buildFakeRepository();
  const { provider, calls } = buildFakeProvider((section) =>
    section === "dialogue_style" ? emitResponse(section, { signals: [], noEvidence: false }) : emitResponse(section, signalsBody())
  );

  const result = await runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1" });

  expect(calls.filter((call) => call.section === "dialogue_style")).toHaveLength(2);
  expect(result.sectionStatuses.dialogue_style).toBe("failed_validation");
  expect(result.sectionStatuses.role_profile).toBe("extracted");
  expect(hasFailedSection(result.sectionStatuses)).toBe(true);
  const failedRecord = state.recorded.find((entry) => entry.section === "dialogue_style");
  expect(failedRecord?.sectionStatus).toBe("failed_validation");
  // The aggregate rollup and verify steps still complete so merge can proceed to completed_partial.
  expect(state.rollups).toHaveLength(1);
  expect(state.verifyAggregates).toHaveLength(1);
});

test("role_profile failure fails the run but no longer blocks the other domains (092 full concurrency)", async () => {
  const { repository, state } = buildFakeRepository();
  const { provider, calls } = buildFakeProvider((section) =>
    section === "role_profile" ? new Error("provider unavailable") : emitResponse(section, signalsBody())
  );

  await expect(
    runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1" })
  ).rejects.toBeInstanceOf(WorkerProviderError);

  // Core failure still fails the run, but the fail-fast serial gate is gone: every domain is attempted
  // in the one concurrency pool (role_profile twice for its bounded in-delivery retry).
  expect(new Set(calls.map((call) => call.section))).toEqual(new Set(allSections));
  expect(calls.filter((call) => call.section === "role_profile")).toHaveLength(2);
  const failedRecord = state.recorded.find((entry) => entry.section === "role_profile");
  expect(failedRecord?.sectionStatus).toBe("failed_provider");
  // The run throws on the aggregated core failure before the rollup, so no rollup is written.
  expect(state.rollups).toHaveLength(0);
});

test("reasoningEffort override is applied uniformly to every fixed section call", async () => {
  const { repository } = buildFakeRepository();
  const { provider, calls } = buildFakeProvider((section) => emitResponse(section, signalsBody()));

  await runProfileSectionExtraction({
    repository,
    provider,
    workspaceId: "ws_1",
    profileBuildRunId: "run_1",
    reasoningEffort: "low"
  });

  // 092 slice 1: the env-injected effort overrides every per-section budget (default would be medium).
  expect(calls).toHaveLength(5);
  expect(calls.every((call) => call.reasoningEffort === "low")).toBe(true);
});

test("non-final delivery with a failed non-core section throws retryable so BullMQ redelivers", async () => {
  const { repository } = buildFakeRepository();
  const { provider } = buildFakeProvider((section) =>
    section === "topic_memory" ? new Error("transient 429") : emitResponse(section, signalsBody())
  );

  await expect(
    runProfileSectionExtraction({
      repository,
      provider,
      workspaceId: "ws_1",
      profileBuildRunId: "run_1",
      attemptContext: { attemptsMade: 0, maxAttempts: 3 }
    })
  ).rejects.toBeInstanceOf(WorkerProviderError);
});

test("noEvidence without a reason is rejected by the contract and lands failed_validation", async () => {
  const { repository } = buildFakeRepository();
  const { provider, calls } = buildFakeProvider((section) =>
    section === "relationship_memory" ? emitResponse(section, { noEvidence: true }) : emitResponse(section, signalsBody())
  );

  const result = await runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1" });

  expect(result.sectionStatuses.relationship_memory).toBe("failed_validation");
  expect(calls.filter((call) => call.section === "relationship_memory")).toHaveLength(2);
});

test("noEvidenceReason quoting source text verbatim is redacted before persistence", async () => {
  const { repository, state } = buildFakeRepository();
  const { provider } = buildFakeProvider((section) =>
    section === "topic_memory"
      ? emitResponse(section, { noEvidence: true, noEvidenceReason: "对话仅包含 我更看重长期主义，先跑个小实验再决定。 无话题立场。" })
      : emitResponse(section, signalsBody())
  );

  const result = await runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1" });

  expect(result.sectionStatuses.topic_memory).toBe("empty_no_evidence");
  const topicRecord = state.recorded.find((entry) => entry.section === "topic_memory");
  expect(String(topicRecord?.noEvidenceReason)).toContain("[REDACTED]");
  expect(String(topicRecord?.noEvidenceReason)).not.toContain("我更看重长期主义");
});

test("provider-valid noise is canonicalized instead of failing the section", async () => {
  const { repository } = buildFakeRepository();
  const { provider } = buildFakeProvider((section) => {
    if (section === "dialogue_style") {
      // noEvidence:false + empty-string warning alongside real signals is JSON-schema-valid noise.
      return emitResponse(section, { ...signalsBody(), noEvidence: false, warnings: [""] });
    }
    if (section === "topic_memory") {
      // An over-limit reason is truncated, not rejected (the 300 cap is contract-side only).
      return emitResponse(section, { noEvidence: true, noEvidenceReason: `理由:${"很".repeat(400)}` });
    }
    return emitResponse(section, signalsBody());
  });

  const result = await runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1" });

  expect(result.sectionStatuses.dialogue_style).toBe("extracted");
  expect(result.sectionStatuses.topic_memory).toBe("empty_no_evidence");
});

test("model-authored warnings pass the verbatim-source leak scan before verification", async () => {
  const { repository, state } = buildFakeRepository();
  const { provider } = buildFakeProvider((section) =>
    section === "decision_action"
      ? emitResponse(section, {
          ...signalsBody(),
          warnings: ["skipped candidate quoting 我更看重长期主义，先跑个小实验再决定。 as non-target"]
        })
      : emitResponse(section, signalsBody())
  );

  await runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1" });

  const decisionVerify = state.verified.find((entry) => entry.section === "decision_action") as {
    signalSet: { warnings?: string[] };
  };
  expect(decisionVerify.signalSet.warnings?.[0]).toContain("[REDACTED]");
  expect(decisionVerify.signalSet.warnings?.[0]).not.toContain("我更看重长期主义");
});

test("echoed section mismatch is a contract violation, not silently accepted", async () => {
  const { repository } = buildFakeRepository();
  const { provider } = buildFakeProvider((section) =>
    section === "decision_action" ? emitResponse("topic_memory", signalsBody()) : emitResponse(section, signalsBody())
  );

  const result = await runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1" });

  expect(result.sectionStatuses.decision_action).toBe("failed_validation");
});

test("non-enum echoed section values never reach persisted error text verbatim", async () => {
  const { repository, state } = buildFakeRepository();
  const leakedText = "周三去医院复查，别告诉我妈";
  const { provider } = buildFakeProvider((section) =>
    section === "decision_action"
      ? { ...emitResponse(section, signalsBody()), parsedJson: { section: leakedText, ...signalsBody() } }
      : emitResponse(section, signalsBody())
  );

  const result = await runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1" });

  expect(result.sectionStatuses.decision_action).toBe("failed_validation");
  const failedRecord = state.recorded.find((entry) => entry.section === "decision_action");
  expect(JSON.stringify(failedRecord)).not.toContain(leakedText);
});

test("replaying an already succeeded section performs zero provider calls", async () => {
  const { repository, state } = buildFakeRepository();
  state.steps.set("extract_profile_patch:role_profile", {
    status: "succeeded",
    outputSummary: { sectionStatus: "extracted", observationCount: 3, warningCount: 0 }
  });
  const { provider, calls } = buildFakeProvider((section) => emitResponse(section, signalsBody()));

  const result = await runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1" });

  expect(calls.some((call) => call.section === "role_profile")).toBe(false);
  expect(calls).toHaveLength(4);
  const replayed = result.outcomes.find((outcome) => outcome.section === "role_profile");
  expect(replayed).toMatchObject({ replayed: true, providerCallCount: 0, observationCount: 3 });
});

test("langchain runtime is rejected until B5 lands", async () => {
  const { repository } = buildFakeRepository();
  const { provider } = buildFakeProvider((section) => emitResponse(section, signalsBody()));

  await expect(
    runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1", runtime: "langchain" })
  ).rejects.toBeInstanceOf(WorkerFinalInvariantError);
});

test("section concurrency env loader validates its input", () => {
  expect(loadProfileBuildSectionConcurrency({})).toBe(5);
  expect(loadProfileBuildSectionConcurrency({ PROFILE_BUILD_SECTION_CONCURRENCY: "4" })).toBe(4);
  expect(() => loadProfileBuildSectionConcurrency({ PROFILE_BUILD_SECTION_CONCURRENCY: "zero" })).toThrow();
  expect(() => loadProfileBuildSectionConcurrency({ PROFILE_BUILD_SECTION_CONCURRENCY: "0" })).toThrow();
});

type FakeAiMessage = Awaited<ReturnType<ProfileBuildLangChainModel["invoke"]>>;

// Builds a fake AIMessage-shaped object carrying one tool call plus provider usage metadata.
function agentToolCallMessage(name: string, args: Record<string, unknown>): FakeAiMessage {
  return {
    content: "",
    tool_calls: [{ name, args, id: `call_${name}_${Math.floor(Math.random() * 1e6)}`, type: "tool_call" }],
    response_metadata: {
      usage: { input_tokens: 100, output_tokens: 20, total_tokens: 120, input_tokens_details: { cached_tokens: 50 } }
    }
  } as unknown as FakeAiMessage;
}

// Creates a scripted fake LangChain model answering per section (detected from the guidance text).
function createScriptedBuildModel(
  script: Record<string, FakeAiMessage[]>,
  options: { probeError?: string; invokeErrorSections?: string[] } = {}
): ProfileBuildLangChainModel {
  const cursors = new Map<string, number>();
  return {
    ensureFunctionCallingAvailable: async () => {
      if (options.probeError !== undefined) {
        throw new Error(options.probeError);
      }
    },
    invoke: async (messages) => {
      const humanText = String((messages[1] as { content?: unknown })?.content ?? "");
      const section = /Section = (\w+)/.exec(humanText)?.[1] ?? "unknown";
      if (options.invokeErrorSections?.includes(section) === true) {
        throw new Error(`transport failure for ${section}`);
      }
      const cursor = cursors.get(section) ?? 0;
      cursors.set(section, cursor + 1);
      const queued = script[section]?.[cursor];
      return queued ?? ({ content: "continue", tool_calls: [] } as unknown as FakeAiMessage);
    }
  };
}

// Builds the per-section emit tool-call script emitting one fixture signal.
function emitScriptFor(section: string): FakeAiMessage[] {
  return [
    agentToolCallMessage("emit_profile_section_signals", {
      section,
      signals: [
        {
          targetRoleHint: "Alice",
          observations: [{ claim: "Alice 采用先实验后决策的方式。", evidencePointers: [{ messageId: "src1:m1", quote: "先跑个小实验再决定" }] }]
        }
      ]
    })
  ];
}

test("langchain runtime drives all five sections through the agent loop with immediate verification", async () => {
  const { repository, state } = buildFakeRepository();
  const { provider, calls } = buildFakeProvider((section) => emitResponse(section, signalsBody()));
  const model = createScriptedBuildModel(Object.fromEntries(allSections.map((section) => [section, emitScriptFor(section)])));

  const result = await runProfileSectionExtraction({
    repository,
    provider,
    workspaceId: "ws_1",
    profileBuildRunId: "run_1",
    runtime: "langchain",
    langchainModel: model
  });

  // The fixed provider is never billed on the agentic path.
  expect(calls).toHaveLength(0);
  expect(Object.values(result.sectionStatuses)).toEqual(["extracted", "extracted", "extracted", "extracted", "extracted"]);
  expect(state.verified).toHaveLength(5);
  const roleRecord = state.recorded.find((entry) => entry.section === "role_profile") as {
    agentRunSummary: Record<string, unknown>;
    providerTrace: { tokenUsage: Record<string, unknown> };
    toolCalls: Array<Record<string, unknown>>;
  };
  expect(roleRecord.agentRunSummary).toMatchObject({ strategy: "langchain", stopReason: "completed", section: "role_profile" });
  expect(roleRecord.agentRunSummary.fallbackReason).toBeUndefined();
  expect(roleRecord.providerTrace.tokenUsage).toMatchObject({ input_tokens: 100, input_tokens_details: { cached_tokens: 50 } });
  const toolCalls = roleRecord.toolCalls as Array<Record<string, unknown>>;
  expect(toolCalls[0]).toMatchObject({ toolName: "emit_profile_section_signals", toolKind: "extract" });
  expect((toolCalls[0]?.outputSummary as Record<string, unknown>).agentToolKind).toBe("extract_emit");
});

test("capability probe failure degrades each section to the fixed call with an explicit fallbackReason", async () => {
  const { repository, state } = buildFakeRepository();
  const { provider, calls } = buildFakeProvider((section) => emitResponse(section, signalsBody()));
  const model = createScriptedBuildModel({}, { probeError: "no function_call support" });

  const result = await runProfileSectionExtraction({
    repository,
    provider,
    workspaceId: "ws_1",
    profileBuildRunId: "run_1",
    runtime: "langchain",
    langchainModel: model
  });

  expect(Object.values(result.sectionStatuses)).toEqual(["extracted", "extracted", "extracted", "extracted", "extracted"]);
  // The section still completes through the fixed channel (one provider call per section).
  expect(calls).toHaveLength(5);
  const roleRecord = state.recorded.find((entry) => entry.section === "role_profile") as {
    agentRunSummary: Record<string, unknown>;
    providerTrace: { tokenUsage: Record<string, unknown> };
    toolCalls: Array<Record<string, unknown>>;
  };
  expect(roleRecord.agentRunSummary).toMatchObject({ strategy: "fixed", fallbackReason: "capability_probe_failed" });
});

test("mid-loop transport failure maps to failed_provider without failing a non-core domain", async () => {
  const { repository, state } = buildFakeRepository();
  const { provider } = buildFakeProvider((section) => emitResponse(section, signalsBody()));
  const model = createScriptedBuildModel(Object.fromEntries(allSections.map((section) => [section, emitScriptFor(section)])), {
    invokeErrorSections: ["topic_memory"]
  });

  const result = await runProfileSectionExtraction({
    repository,
    provider,
    workspaceId: "ws_1",
    profileBuildRunId: "run_1",
    runtime: "langchain",
    langchainModel: model
  });

  expect(result.sectionStatuses.topic_memory).toBe("failed_provider");
  expect(result.sectionStatuses.role_profile).toBe("extracted");
  const topicRecord = state.recorded.find((entry) => entry.section === "topic_memory") as {
    agentRunSummary: Record<string, unknown>;
    errorSummary: Record<string, unknown>;
  };
  expect(topicRecord.agentRunSummary).toMatchObject({ strategy: "langchain", stopReason: "failed_provider" });
  expect(topicRecord.errorSummary).toMatchObject({ kind: "failed_provider" });
});

test("langchain runtime without an injected model is an invariant error", async () => {
  const { repository } = buildFakeRepository();
  const { provider } = buildFakeProvider((section) => emitResponse(section, signalsBody()));

  await expect(
    runProfileSectionExtraction({ repository, provider, workspaceId: "ws_1", profileBuildRunId: "run_1", runtime: "langchain" })
  ).rejects.toBeInstanceOf(WorkerFinalInvariantError);
});

test("loop-injected dry-run verifier decisions match the authoritative verify function body", async () => {
  const prepared = {
    run: { id: "run_1", sourceDocumentIds: ["doc_a"], policyVersion: "p", promptVersion: "v" },
    requestHash: "hash_run",
    messages: [
      {
        id: "cm_1",
        sourceDocumentId: "doc_a",
        sourceMessageId: "m1",
        orderIndex: 0,
        sourceSpeakerLabel: "Alice",
        text: "我更看重长期主义，先跑个小实验再决定。",
        sourceSpan: {},
        timestamp: null
      }
    ],
    speakerBindings: [
      {
        sourceDocumentId: "doc_a",
        sourceSpeakerLabel: "Alice",
        workspaceRoleId: "role_1",
        workspaceRoleDisplayName: "Alice",
        profileClass: "target" as const,
        action: "bind_existing_target"
      }
    ],
    targetRoles: [{ id: "role_1", displayName: "Alice", profileClass: "target" as const }]
  };
  const verifier = buildSectionDryRunVerifier(prepared as never);
  const candidates = [
    { targetRoleHint: "Alice", claim: "Alice 重视长期主义。", evidencePointers: [{ messageId: "src1:m1", quote: "我更看重长期主义" }] },
    { targetRoleHint: "Alice", claim: "Alice 不看重证据。", evidencePointers: [{ messageId: "src1:m1", quote: "这句话不在原文里" }] },
    { targetRoleHint: "Alice", claim: "Alice 采用小实验策略。", evidencePointers: [{ messageId: "src1:m99", quote: "先跑个小实验再决定" }] }
  ];

  const dryRun = await verifier.verifyDryRun({ section: "role_profile", candidates });

  const context = buildVerificationContext({
    messages: prepared.messages as never,
    sourceDocumentIds: prepared.run.sourceDocumentIds,
    speakerBindings: prepared.speakerBindings as never,
    targetRoles: prepared.targetRoles as never
  });
  const authoritative = candidates.map((candidate) =>
    verifyCandidateObservation(context, candidate.targetRoleHint, "role_profile", {
      claim: candidate.claim,
      evidencePointers: candidate.evidencePointers
    })
  );

  expect(dryRun.results).toHaveLength(3);
  for (const [index, decision] of dryRun.results.entries()) {
    const expected = authoritative[index]?.rejectionReason === undefined ? "accept" : "reject";
    expect(decision.decision, `candidate ${index}`).toBe(expected);
    expect(decision.rejectionReason).toBe(authoritative[index]?.rejectionReason);
  }
  // The wrong-messageId candidate with a unique exact quote hit is repaired, not rejected (level 0).
  expect(dryRun.results[2]).toMatchObject({ decision: "accept", pointerRepaired: true });
  // Rejections carry registry remediation guidance for the loop feedback.
  expect(dryRun.results[1]?.rejectionReason).toBe("quote_mismatch");
  expect(typeof dryRun.results[1]?.remediationHint).toBe("string");
  expect(dryRun.results[1]?.modelFixable).toBe(true);
});

test("section failure audit table covers both failure kinds across core and attempt position", () => {
  expect(resolveSectionFailureAction("failed_provider", true, true).action).toBe("throw_retryable");
  expect(resolveSectionFailureAction("failed_validation", true, true).action).toBe("throw_final");
  expect(resolveSectionFailureAction("failed_validation", true, false).action).toBe("throw_retryable");
  expect(resolveSectionFailureAction("failed_provider", false, true).action).toBe("record_continue_partial");
  expect(resolveSectionFailureAction("failed_validation", false, true).action).toBe("record_continue_partial");
  expect(resolveSectionFailureAction("failed_provider", false, false).action).toBe("throw_retryable");
});
