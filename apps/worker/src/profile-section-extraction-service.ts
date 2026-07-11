// Per-section ProfileBuild extraction service (B4): the shared runtime skeleton that fans one build
// run out into five independent per-section extraction channels — all five domains run in one bounded
// concurrency pool (094 slice 1 dropped the role_profile-first serial gate; the user prioritizes wall
// clock, so failures are aggregated after every domain completes instead of fail-fasting the run before
// the non-core domains start). It records section-scoped provider traces/steps/toolcalls and
// authoritatively verifies every successful section immediately. The fixed runtime is a single
// structured-JSON call per section and is the permanent fallback + attribution baseline; the langchain
// (agentic) runtime plugs into the same skeleton in B5. Cache-prefix discipline (ADR-012 §3): the
// instructions and the leading canonical-message payload stay byte-identical across the five calls, so
// concurrent calls still share the longest implicit-cache prefix; only the appended per-section guidance
// differs. Failure semantics are unchanged from the serial design: role_profile (core) failure still
// fails the whole run, non-core failures still land completed_partial on the final delivery and force a
// redelivery on non-final ones (the profileBuildSectionFailureAudit table in errors.ts is authoritative).
import { createHash } from "node:crypto";
import {
  buildExtractionSourceIndexMap,
  parseProfileSectionExtractionEmit,
  profileBuildSectionStepName,
  profileSectionSchema,
  profileSectionVerifyDryrunResultSchema,
  qualifiedExtractionMessageId,
  type ProfileBuildSectionStatus,
  type ProfileBuildSectionStatusMap,
  type ProfileExtractionSignalSet,
  type ProfileSection,
  type ProfileSectionExtractionEmit
} from "@persona-memory/contracts";
import {
  ProfileBuildRepository,
  ProfileBuildRepositoryError,
  dryRunVerifyCandidates,
  redactNoEvidenceReason,
  type ProfileSectionExtractionToolCallInput,
  type VerifyProfileSectionCandidatesResult
} from "@persona-memory/db";
import {
  POLICY_VERSION,
  getDeepAgentConfig,
  getProviderResponseSchema,
  getToolSurface,
  profileSectionGuidance,
  rejectionRemediationTable,
  resolveActivePrompt,
  type ReasoningEffort
} from "@persona-memory/ai";
import {
  ProfileBuildAgentProviderError,
  ProfileBuildCapabilityProbeError,
  runProfileSectionAgent,
  type ProfileBuildAgentToolCall,
  type ProfileBuildLangChainModel,
  type ProfileSectionAgentResult,
  type ProfileSectionDryRunVerifier
} from "@persona-memory/deepagent-runtime";
import {
  WorkerFinalInvariantError,
  WorkerFinalValidationError,
  WorkerProviderError,
  resolveSectionFailureAction
} from "./errors";
import {
  ProfileExtractionProviderError,
  type ProfileExtractionProvider,
  type ProfileExtractionProviderResponse
} from "./profile-extraction-provider";

const sectionEmitSurfaceId = "profile.extract.section_signals.emit.v1";
const sectionEmitInputSchemaId = "schema.profile.extract.section_signals.emit.input.v1";
const extractionAgentConfigId = "deepagent.profile_extraction_agent.v1";
const defaultSectionConcurrency = 5;
const providerAttemptsPerDelivery = 2;
const coreSection: ProfileSection = "role_profile";

export type ProfileBuildRuntime = "fixed" | "langchain";

export interface ProfileBuildAttemptContext {
  attemptsMade: number;
  maxAttempts: number;
}

export interface RunProfileSectionExtractionInput {
  repository: ProfileBuildRepository;
  provider: ProfileExtractionProvider;
  workspaceId: string;
  profileBuildRunId: string;
  runtime?: ProfileBuildRuntime;
  langchainModel?: ProfileBuildLangChainModel;
  sectionConcurrency?: number;
  // 094 slice 1: uniformly overrides every section budget's reasoningEffort (the config keeps its
  // per-section structure as the default). Only the fixed structured-JSON call sends reasoning.effort;
  // the langchain loop ignores it. Undefined keeps the registered config value (medium, 091/D4).
  reasoningEffort?: ReasoningEffort;
  attemptContext?: ProfileBuildAttemptContext;
}

export interface SectionExtractionOutcome {
  section: ProfileSection;
  sectionStatus: ProfileBuildSectionStatus;
  observationCount: number;
  warningCount: number;
  providerCallCount: number;
  replayed: boolean;
  acceptedCount?: number;
  rejectedCount?: number;
  noEvidenceReason?: string;
  errorMessage?: string;
}

export interface RunProfileSectionExtractionResult {
  sectionStatuses: ProfileBuildSectionStatusMap;
  outcomes: SectionExtractionOutcome[];
  totalProviderCallCount: number;
}

interface SectionExtractionRegistry {
  surfaceId: string;
  policyVersion: string;
  promptTemplateId: string;
  systemPrompt: string;
  taskPrompt: string;
  jsonSchemaId: string;
  jsonSchema: NonNullable<ReturnType<typeof getProviderResponseSchema>>["jsonSchema"];
  maxToolRounds: number;
  sectionBudgets: Readonly<Record<string, Readonly<{ maxOutputTokens: number; reasoningEffort: ReasoningEffort }>>>;
}

interface SharedExtractionContext {
  registry: SectionExtractionRegistry;
  prepared: Awaited<ReturnType<ProfileBuildRepository["prepareProfileExtractionInput"]>>;
  sharedPayload: Record<string, unknown>;
  // JSON-serialized shared payload for the agentic loop (messages first, byte-identical per run).
  payloadText: string;
  // Deterministic dry-run verifier over the full run message set (ADR-013: same body as authoritative).
  verifier: ProfileSectionDryRunVerifier;
}

// Runs the per-section extraction fan-out for one build run and returns per-domain terminal statuses.
export async function runProfileSectionExtraction(input: RunProfileSectionExtractionInput): Promise<RunProfileSectionExtractionResult> {
  const runtime = input.runtime ?? "fixed";
  if (runtime === "langchain" && input.langchainModel === undefined) {
    throw new WorkerFinalInvariantError("PROFILE_BUILD_RUNTIME=langchain requires an injected LangChain model instance.");
  }

  try {
    const registry = resolveSectionExtractionRegistry(input.reasoningEffort);
    const prepared = await input.repository.prepareProfileExtractionInput({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId
    });
    await input.repository.ensureSectionExtractionSteps({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId
    });
    await input.repository.markProfileBuildStepRunning({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      stepName: "extract_profile_patch"
    });

    const sharedPayload = buildSharedExtractionPayload(prepared);
    const context: SharedExtractionContext = {
      registry,
      prepared,
      sharedPayload,
      payloadText: JSON.stringify(sharedPayload),
      verifier: buildSectionDryRunVerifier(prepared)
    };
    const attemptContext = input.attemptContext ?? { attemptsMade: 0, maxAttempts: 1 };
    const isFinalAttempt = attemptContext.attemptsMade + 1 >= attemptContext.maxAttempts;

    // 094 slice 1: all five domains run in one bounded pool (runWithConcurrency preserves input order,
    // so outcomes stay section-ordered). role_profile no longer gates the run — its failure is handled
    // in the aggregated pass below, preserving the audit-table semantics without the serial wall-clock.
    const concurrency = normalizeSectionConcurrency(input.sectionConcurrency);
    const outcomes = await runWithConcurrency(profileSectionSchema.options, concurrency, async (section) =>
      processSection(input, context, section, attemptContext)
    );

    const failedOutcomes = outcomes.filter((outcome) => isFailedSectionStatus(outcome.sectionStatus));
    const coreFailure = failedOutcomes.find((outcome) => outcome.section === coreSection);
    if (coreFailure !== undefined) {
      // Core (role_profile) failure always fails the whole run (fail semantics preserved). The core
      // outcome leads the array so throwForSectionFailures classifies it with isCore=true.
      throwForSectionFailures([coreFailure, ...failedOutcomes.filter((outcome) => outcome !== coreFailure)], isFinalAttempt);
    }
    if (failedOutcomes.length > 0 && !isFinalAttempt) {
      // Non-final delivery with only non-core failures: let BullMQ redeliver so just the failed domains
      // retry; the succeeded section steps are durable and replay as no-ops with zero provider calls.
      // (Final delivery falls through to completed_partial.)
      throwForSectionFailures(failedOutcomes, false);
    }

    const sectionStatuses = buildSectionStatusMap(outcomes);
    await input.repository.markSectionExtractionRollupCompleted({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      summary: { strategy: runtime, failedSectionCount: failedOutcomes.length }
    });
    await input.repository.markProfileBuildStepRunning({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      stepName: "verify_candidate_signals"
    });
    await input.repository.markVerifyCandidateSignalsSucceeded({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      summary: { sectionStatuses, strategy: runtime }
    });

    return {
      sectionStatuses,
      outcomes,
      totalProviderCallCount: outcomes.reduce((sum, outcome) => sum + outcome.providerCallCount, 0)
    };
  } catch (error) {
    if (
      error instanceof WorkerProviderError ||
      error instanceof WorkerFinalValidationError ||
      error instanceof WorkerFinalInvariantError
    ) {
      throw error;
    }
    if (error instanceof ProfileBuildRepositoryError) {
      throw new WorkerFinalInvariantError(error.message);
    }

    throw error;
  }
}

// Parses the section-concurrency env override; unset falls back to the five-domain full-concurrency
// default (094 slice 1). Non-integer / sub-1 values throw so a typo fails startup rather than silently
// serializing extraction.
export function loadProfileBuildSectionConcurrency(env: Record<string, string | undefined> = process.env): number {
  const raw = env.PROFILE_BUILD_SECTION_CONCURRENCY;
  if (raw === undefined) {
    return defaultSectionConcurrency;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Invalid PROFILE_BUILD_SECTION_CONCURRENCY '${raw}'. Expected a positive integer.`);
  }

  return parsed;
}

// Processes one section: replays a succeeded step as a no-op, otherwise extracts (with one bounded
// in-delivery retry), records the section terminal state, and immediately verifies extracted signals.
async function processSection(
  input: RunProfileSectionExtractionInput,
  context: SharedExtractionContext,
  section: ProfileSection,
  attemptContext: ProfileBuildAttemptContext
): Promise<SectionExtractionOutcome> {
  const stepName = profileBuildSectionStepName(section);
  const existing = await input.repository.getProfileBuildStep({
    workspaceId: input.workspaceId,
    profileBuildRunId: input.profileBuildRunId,
    stepName
  });
  if (existing?.status === "succeeded") {
    // Replay of an already succeeded section is the roadmap's zero-provider-call idempotency gate.
    return buildReplayOutcome(section, existing.outputSummary);
  }

  await input.repository.markProfileBuildStepRunning({
    workspaceId: input.workspaceId,
    profileBuildRunId: input.profileBuildRunId,
    stepName
  });

  const budget = context.registry.sectionBudgets[section];
  if (budget === undefined) {
    throw new WorkerFinalInvariantError(`Missing section budget for '${section}' in ${extractionAgentConfigId}.`);
  }

  const sectionRequestHash = deriveSectionRequestHash(context.prepared.requestHash, section);
  if ((input.runtime ?? "fixed") === "langchain") {
    return processSectionViaAgent(input, context, section, attemptContext, budget, sectionRequestHash);
  }

  return processSectionViaFixed(input, context, section, attemptContext, budget, sectionRequestHash);
}

// Runs the fixed single-structured-call channel for one section. Also serves as the per-section
// fallback when the agentic capability probe fails (fixedFallbackReason then rides into the
// persisted agent-run summary so fallback can never silently become the main path).
async function processSectionViaFixed(
  input: RunProfileSectionExtractionInput,
  context: SharedExtractionContext,
  section: ProfileSection,
  attemptContext: ProfileBuildAttemptContext,
  budget: Readonly<{ maxOutputTokens: number; reasoningEffort: ReasoningEffort }>,
  sectionRequestHash: string,
  fixedFallbackReason?: string
): Promise<SectionExtractionOutcome> {
  const seqBase = attemptContext.attemptsMade * (providerAttemptsPerDelivery + 2);
  const toolCalls: ProfileSectionExtractionToolCallInput[] = [];
  let providerCallCount = 0;
  let lastProviderResponse: ProfileExtractionProviderResponse | undefined;
  let lastFailure: { kind: "provider" | "validation"; message: string } | undefined;
  let emit: ProfileSectionExtractionEmit | undefined;

  for (let attempt = 1; attempt <= providerAttemptsPerDelivery; attempt += 1) {
    let providerResponse: ProfileExtractionProviderResponse;
    try {
      providerCallCount += 1;
      providerResponse = await input.provider.generateProfileExtraction({
        systemPrompt: context.registry.systemPrompt,
        taskPrompt: context.registry.taskPrompt,
        jsonSchemaId: context.registry.jsonSchemaId,
        jsonSchema: context.registry.jsonSchema,
        policyVersion: context.registry.policyVersion,
        promptTemplateId: context.registry.promptTemplateId,
        providerSurfaceId: context.registry.surfaceId,
        providerInput: buildSectionProviderInput(context.sharedPayload, section),
        maxOutputTokens: budget.maxOutputTokens,
        reasoningEffort: budget.reasoningEffort
      });
    } catch (error) {
      lastFailure = { kind: "provider", message: redactSectionError(error) };
      toolCalls.push(buildAttemptToolCall(seqBase + attempt, section, "failed", { attempt, kind: "provider_error", error: lastFailure.message }));
      continue;
    }

    lastProviderResponse = providerResponse;
    const normalized = parseProfileSectionExtractionEmit(providerResponse.parsedJson, section);
    if (!normalized.ok) {
      lastFailure = { kind: "validation", message: normalized.message };
      toolCalls.push(buildAttemptToolCall(seqBase + attempt, section, "rejected", { attempt, kind: "contract_rejected", error: normalized.message }));
      continue;
    }

    // Model-authored warnings flow into trace_issues via verification, so they pass the same
    // verbatim-source leak scan as noEvidenceReason before anything downstream sees them.
    emit = { ...normalized.emit, ...sanitizeEmitWarnings(normalized.emit.warnings, context.prepared.messages) };
    toolCalls.push(
      buildAttemptToolCall(seqBase + attempt, section, "succeeded", {
        attempt,
        kind: emit.noEvidence === true ? "no_evidence" : "signals",
        signalCount: emit.signals?.length ?? 0,
        observationCount: countEmitObservations(emit)
      })
    );
    break;
  }

  if (emit === undefined) {
    return recordFailedSection(input, section, {
      sectionStatus: lastFailure?.kind === "provider" ? "failed_provider" : "failed_validation",
      failureMessage: lastFailure?.message ?? "Section extraction produced no parsable emit.",
      providerCallCount,
      sectionRequestHash,
      toolCalls,
      ...(fixedFallbackReason === undefined ? {} : { fixedFallbackReason }),
      // Attach the HTTP response only when the terminal failure is a contract rejection of that same
      // response; a transport failure on the last attempt must not inherit an earlier attempt's usage.
      lastProviderResponse: lastFailure?.kind === "validation" ? lastProviderResponse : undefined,
      context
    });
  }

  if (emit.noEvidence === true) {
    const redacted = redactNoEvidenceReason(emit.noEvidenceReason ?? "", context.prepared.messages);
    const recorded = await input.repository.recordProfileSectionExtractionResult({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      section,
      sectionStatus: "empty_no_evidence",
      observationCount: 0,
      warningCount: emit.warnings?.length ?? 0,
      noEvidenceReason: redacted.sanitized,
      agentRunSummary: buildAgentRunSummary(providerCallCount, redacted.redactedCount, "completed", fixedFallbackReason),
      providerTrace: buildSectionProviderTrace(context, sectionRequestHash, section, "parsed", lastProviderResponse, {
        noEvidence: true,
        warningCount: emit.warnings?.length ?? 0
      }),
      toolCalls
    });

    return {
      section,
      sectionStatus: "empty_no_evidence",
      observationCount: 0,
      warningCount: emit.warnings?.length ?? 0,
      providerCallCount,
      replayed: false,
      noEvidenceReason: recorded.step.outputSummary.noEvidenceReason as string
    };
  }

  const observationCount = countEmitObservations(emit);
  const recorded = await input.repository.recordProfileSectionExtractionResult({
    workspaceId: input.workspaceId,
    profileBuildRunId: input.profileBuildRunId,
    section,
    sectionStatus: "extracted",
    observationCount,
    warningCount: emit.warnings?.length ?? 0,
    agentRunSummary: buildAgentRunSummary(providerCallCount, 0, "completed", fixedFallbackReason),
    providerTrace: buildSectionProviderTrace(context, sectionRequestHash, section, "parsed", lastProviderResponse, {
      signalCount: emit.signals?.length ?? 0,
      observationCount,
      warningCount: emit.warnings?.length ?? 0
    }),
    toolCalls
  });

  // Authoritative per-section verification runs the moment the emit succeeds (ADR-013): verified
  // observations/evidence are persisted with deterministic ids, so a redelivery converges instead of
  // duplicating. A crash between the record above and this verify leaves a succeeded step without
  // observations; that narrow window trades against re-billing every replayed section and is accepted.
  const verification: VerifyProfileSectionCandidatesResult = await input.repository.verifyProfileSectionCandidates({
    workspaceId: input.workspaceId,
    profileBuildRunId: input.profileBuildRunId,
    section,
    signalSet: buildSignalSetFromEmit(emit, section),
    ...(recorded.providerTrace === undefined ? {} : { providerTraceId: recorded.providerTrace.id })
  });

  return {
    section,
    sectionStatus: "extracted",
    observationCount,
    warningCount: verification.warningCount,
    providerCallCount,
    replayed: false,
    acceptedCount: verification.acceptedCount,
    rejectedCount: verification.rejectedCount
  };
}

// Runs the agentic (langchain) channel for one section: bounded tool loop with in-loop dry-run
// feedback, then the SAME persistence + immediate authoritative verification as the fixed channel.
// Capability-probe failures degrade this section to the fixed single call (fallbackReason recorded);
// mid-loop transport failures map to failed_provider through the shared audit table semantics.
async function processSectionViaAgent(
  input: RunProfileSectionExtractionInput,
  context: SharedExtractionContext,
  section: ProfileSection,
  attemptContext: ProfileBuildAttemptContext,
  budget: Readonly<{ maxOutputTokens: number; reasoningEffort: ReasoningEffort }>,
  sectionRequestHash: string
): Promise<SectionExtractionOutcome> {
  const model = input.langchainModel;
  if (model === undefined) {
    throw new WorkerFinalInvariantError("PROFILE_BUILD_RUNTIME=langchain requires an injected LangChain model instance.");
  }
  // Agent loops record more tool rows per delivery than the fixed channel, so the per-delivery seq
  // stride is widened to keep append keys collision-free across BullMQ redeliveries.
  const seqBase = attemptContext.attemptsMade * 100;

  let agentResult: ProfileSectionAgentResult;
  try {
    agentResult = await runProfileSectionAgent({
      model,
      verifier: context.verifier,
      section,
      payloadText: context.payloadText,
      sectionGuidance: profileSectionGuidance[section],
      maxToolRounds: context.registry.maxToolRounds,
      finalMaxOutputTokens: budget.maxOutputTokens
    });
  } catch (error) {
    if (error instanceof ProfileBuildCapabilityProbeError) {
      // Chat-aligned circuit posture: the section still completes through the permanent fixed path.
      return processSectionViaFixed(input, context, section, attemptContext, budget, sectionRequestHash, "capability_probe_failed");
    }
    if (error instanceof ProfileBuildAgentProviderError) {
      await input.repository.recordProfileSectionExtractionResult({
        workspaceId: input.workspaceId,
        profileBuildRunId: input.profileBuildRunId,
        section,
        sectionStatus: "failed_provider",
        observationCount: 0,
        warningCount: 0,
        errorSummary: { kind: "failed_provider", message: error.message.slice(0, 300), rounds: error.rounds },
        agentRunSummary: {
          strategy: "langchain",
          rounds: error.rounds,
          stopReason: "failed_provider"
        },
        providerTrace: buildAgentProviderTrace(context, sectionRequestHash, section, "failed", {
          tokenUsage: error.tokenUsage,
          latencyMs: 0
        }, error.message.slice(0, 300)),
        toolCalls: mapAgentToolCalls(error.toolCalls, seqBase, section)
      });
      return {
        section,
        sectionStatus: "failed_provider",
        observationCount: 0,
        warningCount: 0,
        providerCallCount: error.rounds,
        replayed: false,
        errorMessage: error.message.slice(0, 300)
      };
    }

    throw error;
  }

  const toolCalls = mapAgentToolCalls(agentResult.toolCalls, seqBase, section);
  const agentRunSummary: Record<string, unknown> = { ...agentResult.run };

  if (agentResult.sectionStatus === "failed_validation") {
    const failureMessage = agentResult.run.fallbackReason ?? "Agent loop produced no valid emit.";
    await input.repository.recordProfileSectionExtractionResult({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      section,
      sectionStatus: "failed_validation",
      observationCount: 0,
      warningCount: 0,
      errorSummary: { kind: "failed_validation", message: failureMessage, rounds: agentResult.run.rounds },
      agentRunSummary,
      providerTrace: buildAgentProviderTrace(context, sectionRequestHash, section, "rejected", agentResult, failureMessage),
      toolCalls
    });
    return {
      section,
      sectionStatus: "failed_validation",
      observationCount: 0,
      warningCount: 0,
      providerCallCount: agentResult.run.rounds,
      replayed: false,
      errorMessage: failureMessage
    };
  }

  const emit = agentResult.emit;
  if (emit === undefined) {
    throw new WorkerFinalInvariantError("Agent loop returned a success status without an emit payload.");
  }
  const sanitizedEmit: ProfileSectionExtractionEmit = {
    ...emit,
    ...sanitizeEmitWarnings(emit.warnings, context.prepared.messages)
  };

  if (sanitizedEmit.noEvidence === true) {
    const redacted = redactNoEvidenceReason(sanitizedEmit.noEvidenceReason ?? "", context.prepared.messages);
    const recorded = await input.repository.recordProfileSectionExtractionResult({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      section,
      sectionStatus: "empty_no_evidence",
      observationCount: 0,
      warningCount: sanitizedEmit.warnings?.length ?? 0,
      noEvidenceReason: redacted.sanitized,
      agentRunSummary: {
        ...agentRunSummary,
        ...(redacted.redactedCount > 0 ? { noEvidenceReasonRedactions: redacted.redactedCount } : {})
      },
      providerTrace: buildAgentProviderTrace(context, sectionRequestHash, section, "parsed", agentResult),
      toolCalls
    });
    return {
      section,
      sectionStatus: "empty_no_evidence",
      observationCount: 0,
      warningCount: sanitizedEmit.warnings?.length ?? 0,
      providerCallCount: agentResult.run.rounds,
      replayed: false,
      noEvidenceReason: recorded.step.outputSummary.noEvidenceReason as string
    };
  }

  const observationCount = countEmitObservations(sanitizedEmit);
  const recorded = await input.repository.recordProfileSectionExtractionResult({
    workspaceId: input.workspaceId,
    profileBuildRunId: input.profileBuildRunId,
    section,
    sectionStatus: "extracted",
    observationCount,
    warningCount: sanitizedEmit.warnings?.length ?? 0,
    agentRunSummary,
    providerTrace: buildAgentProviderTrace(context, sectionRequestHash, section, "parsed", agentResult),
    toolCalls
  });
  const verification: VerifyProfileSectionCandidatesResult = await input.repository.verifyProfileSectionCandidates({
    workspaceId: input.workspaceId,
    profileBuildRunId: input.profileBuildRunId,
    section,
    signalSet: buildSignalSetFromEmit(sanitizedEmit, section),
    ...(recorded.providerTrace === undefined ? {} : { providerTraceId: recorded.providerTrace.id })
  });

  return {
    section,
    sectionStatus: "extracted",
    observationCount,
    warningCount: verification.warningCount,
    providerCallCount: agentResult.run.rounds,
    replayed: false,
    acceptedCount: verification.acceptedCount,
    rejectedCount: verification.rejectedCount
  };
}

// Builds the worker-injected deterministic dry-run verifier over the FULL run message set (ADR-013:
// dry-run and authoritative verification share one pure function body); rejection rows are enriched
// with the registry remediation guidance so the loop never burns rounds on unfixable hard rules.
// Exported for the loop-end dry-run/authoritative parity tests.
export function buildSectionDryRunVerifier(
  prepared: Awaited<ReturnType<ProfileBuildRepository["prepareProfileExtractionInput"]>>
): ProfileSectionDryRunVerifier {
  return {
    verifyDryRun: async ({ section, candidates }) => {
      const decisions = dryRunVerifyCandidates({
        messages: prepared.messages,
        sourceDocumentIds: prepared.run.sourceDocumentIds,
        speakerBindings: prepared.speakerBindings,
        targetRoles: prepared.targetRoles,
        candidates: candidates.map((candidate) => ({
          targetRoleHint: candidate.targetRoleHint,
          section,
          observation: {
            claim: candidate.claim,
            evidencePointers: [...candidate.evidencePointers],
            ...(candidate.scopeHint === undefined ? {} : { scopeHint: candidate.scopeHint })
          }
        }))
      });
      const results = decisions.map((decision) => ({
        candidateIndex: decision.index,
        decision: decision.decision,
        ...(decision.rejectionReason === undefined
          ? {}
          : {
              rejectionReason: decision.rejectionReason,
              remediationHint: rejectionRemediationTable[decision.rejectionReason].remediation.slice(0, 300),
              modelFixable: rejectionRemediationTable[decision.rejectionReason].modelFixable
            }),
        ...(decision.pointerRepaired === true ? { pointerRepaired: true } : {})
      }));
      const rejectedCount = results.filter((result) => result.decision === "reject").length;

      return profileSectionVerifyDryrunResultSchema.parse({
        results,
        acceptedCount: results.length - rejectedCount,
        rejectedCount
      });
    }
  };
}

// Maps agent-loop trace rows onto the per-section append toolcall shape (DB toolKind stays
// "extract"; the loop-level kind rides inside outputSummary for Trace Console).
function mapAgentToolCalls(
  rows: readonly ProfileBuildAgentToolCall[],
  seqBase: number,
  section: ProfileSection
): ProfileSectionExtractionToolCallInput[] {
  return rows.map((row) => ({
    seq: seqBase + row.seq,
    toolName: row.toolName,
    toolKind: "extract",
    status: row.status,
    inputSummary: row.inputSummary,
    outputSummary: { section, agentToolKind: row.toolKind, ...row.outputSummary }
  }));
}

// Builds the section provider-trace payload for an agent-loop run (token usage is the raw sum over
// loop rounds so eval cost accounting reads one shape across both runtimes).
function buildAgentProviderTrace(
  context: SharedExtractionContext,
  sectionRequestHash: string,
  section: ProfileSection,
  parseStatus: "parsed" | "rejected" | "failed",
  agentRun: Pick<ProfileSectionAgentResult, "tokenUsage" | "latencyMs"> & { run?: ProfileSectionAgentResult["run"] },
  rejectionReason?: string
): NonNullable<Parameters<ProfileBuildRepository["recordProfileSectionExtractionResult"]>[0]["providerTrace"]> {
  return {
    providerSurfaceId: context.registry.surfaceId,
    promptTemplateId: context.registry.promptTemplateId,
    jsonSchemaId: context.registry.jsonSchemaId,
    policyVersion: context.registry.policyVersion,
    requestHash: sectionRequestHash,
    redactedRequest: {
      profileBuildRunId: context.prepared.run.id,
      runRequestHash: context.prepared.requestHash,
      section,
      strategy: "langchain",
      sourceDocumentCount: context.prepared.run.sourceDocumentIds.length,
      targetRoleCount: context.prepared.targetRoles.length,
      speakerBindingCount: context.prepared.speakerBindings.length,
      messageCount: context.prepared.messages.length
    },
    parseStatus,
    redactedResponse: {
      strategy: "langchain",
      ...(agentRun.run === undefined ? {} : { rounds: agentRun.run.rounds, stopReason: agentRun.run.stopReason })
    },
    tokenUsage: agentRun.tokenUsage as unknown as Record<string, unknown>,
    latencyMs: agentRun.latencyMs,
    ...(rejectionReason === undefined ? {} : { rejectionReason: rejectionReason.slice(0, 300) })
  };
}

// Records a section's terminal failure state and returns its outcome without throwing.
async function recordFailedSection(
  input: RunProfileSectionExtractionInput,
  section: ProfileSection,
  failure: {
    sectionStatus: Extract<ProfileBuildSectionStatus, "failed_provider" | "failed_validation">;
    failureMessage: string;
    providerCallCount: number;
    sectionRequestHash: string;
    toolCalls: ProfileSectionExtractionToolCallInput[];
    lastProviderResponse: ProfileExtractionProviderResponse | undefined;
    context: SharedExtractionContext;
    fixedFallbackReason?: string;
  }
): Promise<SectionExtractionOutcome> {
  await input.repository.recordProfileSectionExtractionResult({
    workspaceId: input.workspaceId,
    profileBuildRunId: input.profileBuildRunId,
    section,
    sectionStatus: failure.sectionStatus,
    observationCount: 0,
    warningCount: 0,
    errorSummary: {
      kind: failure.sectionStatus,
      message: failure.failureMessage,
      providerCallCount: failure.providerCallCount
    },
    agentRunSummary: buildAgentRunSummary(failure.providerCallCount, 0, failure.sectionStatus, failure.fixedFallbackReason),
    providerTrace: buildSectionProviderTrace(
      failure.context,
      failure.sectionRequestHash,
      section,
      failure.sectionStatus === "failed_provider" ? "failed" : "rejected",
      failure.lastProviderResponse,
      {},
      failure.failureMessage
    ),
    toolCalls: failure.toolCalls
  });

  return {
    section,
    sectionStatus: failure.sectionStatus,
    observationCount: 0,
    warningCount: 0,
    providerCallCount: failure.providerCallCount,
    replayed: false,
    errorMessage: failure.failureMessage
  };
}

// Throws the classified worker error mandated by the section-failure audit table for these outcomes.
function throwForSectionFailures(failedOutcomes: SectionExtractionOutcome[], isFinalAttempt: boolean): never {
  const primary = failedOutcomes[0];
  if (primary === undefined) {
    throw new WorkerFinalInvariantError("throwForSectionFailures requires at least one failed outcome.");
  }
  const action = resolveSectionFailureAction(primary.sectionStatus, primary.section === coreSection, isFinalAttempt);
  const description = failedOutcomes
    .map((outcome) => `${outcome.section}=${outcome.sectionStatus}`)
    .join(", ");
  if (action.classification === "final_validation") {
    throw new WorkerFinalValidationError(`Profile section extraction failed terminally (${description}).`);
  }

  throw new WorkerProviderError(`Profile section extraction failed (${description}); failed domains retry on redelivery.`);
}

// Resolves the registered surface, prompt, emit schema, and per-section budgets, failing fast on gaps.
// reasoningEffortOverride (094 slice 1) uniformly replaces every section budget's reasoningEffort while
// keeping the per-section maxOutputTokens; undefined leaves the registered config value untouched.
function resolveSectionExtractionRegistry(reasoningEffortOverride?: ReasoningEffort): SectionExtractionRegistry {
  const surface = getToolSurface(sectionEmitSurfaceId);
  if (surface === undefined) {
    throw new WorkerFinalInvariantError("Missing per-section extraction surface registry entry.");
  }
  if (surface.policyVersion !== POLICY_VERSION) {
    throw new WorkerFinalInvariantError("Per-section extraction surface policy version is not active.");
  }
  let prompt: ReturnType<typeof resolveActivePrompt>;
  try {
    prompt = resolveActivePrompt(sectionEmitSurfaceId);
  } catch (error) {
    throw new WorkerFinalInvariantError(error instanceof Error ? error.message : "Per-section extraction prompt is missing.");
  }
  const emitSchema = getProviderResponseSchema(sectionEmitInputSchemaId);
  if (emitSchema === undefined) {
    throw new WorkerFinalInvariantError("Per-section extraction emit schema registry entry is missing.");
  }
  const config = getDeepAgentConfig(extractionAgentConfigId);
  if (config?.sectionBudgets === undefined) {
    throw new WorkerFinalInvariantError("Per-section extraction agent config or its sectionBudgets is missing.");
  }

  return {
    surfaceId: surface.surfaceId,
    policyVersion: surface.policyVersion,
    promptTemplateId: prompt.promptTemplateId,
    systemPrompt: prompt.systemPrompt,
    taskPrompt: prompt.taskPrompt,
    jsonSchemaId: emitSchema.schemaId,
    jsonSchema: emitSchema.jsonSchema,
    maxToolRounds: config.maxToolRounds ?? 8,
    sectionBudgets: applyReasoningEffortOverride(config.sectionBudgets, reasoningEffortOverride)
  };
}

// Applies the env-injected reasoning-effort override across every section budget, preserving each
// section's maxOutputTokens. Returns the config budgets unchanged when no override is supplied.
function applyReasoningEffortOverride(
  budgets: SectionExtractionRegistry["sectionBudgets"],
  reasoningEffortOverride: ReasoningEffort | undefined
): SectionExtractionRegistry["sectionBudgets"] {
  if (reasoningEffortOverride === undefined) {
    return budgets;
  }

  return Object.fromEntries(
    Object.entries(budgets).map(([section, budget]) => [section, { ...budget, reasoningEffort: reasoningEffortOverride }])
  );
}

// Builds the shared provider payload with canonical messages FIRST so all five section calls (and
// repeat builds over identical sources) share the longest possible implicit-cache token prefix;
// run-scoped ids ride after the messages block (ADR-012 §3).
function buildSharedExtractionPayload(
  prepared: Awaited<ReturnType<ProfileBuildRepository["prepareProfileExtractionInput"]>>
): Record<string, unknown> {
  const sourceIndexMap = buildExtractionSourceIndexMap(prepared.run.sourceDocumentIds);
  return {
    messages: prepared.messages.map((message) => ({
      messageId: qualifiedExtractionMessageId(requireSourceIndex(sourceIndexMap, message.sourceDocumentId), message.sourceMessageId),
      speaker: message.sourceSpeakerLabel,
      // ADR-003 A2 (E5): synthetic persona speech is flagged inline so the model treats it as
      // conversational context only; the verifier hard-rejects it as evidence regardless.
      text: message.origin === "synthetic" ? `[合成上下文] ${message.text}` : message.text
    })),
    targetRoles: prepared.targetRoles,
    speakerBindings: prepared.speakerBindings,
    profileBuildRunId: prepared.run.id,
    policyVersion: prepared.run.policyVersion,
    promptVersion: prepared.run.promptVersion,
    outputContract:
      "Return { section, signals: [{ targetRoleHint, observations: [{ claim, evidencePointers: [{ messageId, quote, role? }], scopeHint? }] }] } XOR { section, noEvidence: true, noEvidenceReason }. Echo the section named in the appended guidance. Do not include backend ids, role ids, source document ids, evidence ref ids, status, or product memory."
  };
}

// Appends the only section-specific content (guidance) at the END of the shared payload.
function buildSectionProviderInput(sharedPayload: Record<string, unknown>, section: ProfileSection): Record<string, unknown> {
  return { ...sharedPayload, sectionGuidance: profileSectionGuidance[section] };
}

// Runs every model-authored warning through the same verbatim-source leak scan as noEvidenceReason
// (they end up in trace_issues via verification, a read-only product surface retention never touches).
function sanitizeEmitWarnings(
  warnings: readonly string[] | undefined,
  messages: readonly { text: string }[]
): { warnings?: string[] } {
  if (warnings === undefined) {
    return {};
  }
  const sanitized = warnings
    .map((warning) => redactNoEvidenceReason(warning, messages).sanitized.slice(0, 240))
    .filter((warning) => warning.length > 0);

  return sanitized.length === 0 ? {} : { warnings: sanitized };
}

// Bridges a per-section emit into the run-level signal set consumed by authoritative verification.
function buildSignalSetFromEmit(emit: ProfileSectionExtractionEmit, section: ProfileSection): ProfileExtractionSignalSet {
  return {
    signals: (emit.signals ?? []).map((signal) => ({
      targetRoleHint: signal.targetRoleHint,
      section,
      observations: signal.observations
    })),
    ...(emit.warnings === undefined ? {} : { warnings: emit.warnings })
  };
}

// Builds the section-scoped provider trace payload persisted alongside the section step.
function buildSectionProviderTrace(
  context: SharedExtractionContext,
  sectionRequestHash: string,
  section: ProfileSection,
  parseStatus: "parsed" | "rejected" | "failed",
  providerResponse: ProfileExtractionProviderResponse | undefined,
  responseExtras: Record<string, unknown>,
  rejectionReason?: string
): NonNullable<Parameters<ProfileBuildRepository["recordProfileSectionExtractionResult"]>[0]["providerTrace"]> {
  return {
    providerSurfaceId: context.registry.surfaceId,
    promptTemplateId: context.registry.promptTemplateId,
    jsonSchemaId: context.registry.jsonSchemaId,
    policyVersion: context.registry.policyVersion,
    requestHash: sectionRequestHash,
    redactedRequest: {
      profileBuildRunId: context.prepared.run.id,
      runRequestHash: context.prepared.requestHash,
      section,
      sourceDocumentCount: context.prepared.run.sourceDocumentIds.length,
      targetRoleCount: context.prepared.targetRoles.length,
      speakerBindingCount: context.prepared.speakerBindings.length,
      messageCount: context.prepared.messages.length
    },
    parseStatus,
    ...(providerResponse === undefined
      ? {}
      : {
          modelRef: providerResponse.modelRef,
          redactedResponse: { ...providerResponse.redactedResponse, ...responseExtras },
          latencyMs: providerResponse.latencyMs,
          ...(providerResponse.tokenUsage === undefined ? {} : { tokenUsage: providerResponse.tokenUsage })
        }),
    ...(rejectionReason === undefined ? {} : { rejectionReason: rejectionReason.slice(0, 300) })
  };
}

// Builds one per-attempt emit toolcall row (append-only; seq offsets by delivery attempt).
function buildAttemptToolCall(
  seq: number,
  section: ProfileSection,
  status: "succeeded" | "failed" | "rejected",
  outputSummary: Record<string, unknown>
): ProfileSectionExtractionToolCallInput {
  return {
    seq,
    toolName: "emit_profile_section_signals",
    toolKind: "extract",
    status,
    outputSummary: { section, ...outputSummary }
  };
}

// Builds the fixed-runtime agent-run summary mirroring the B5 agentic runtime's summary shape;
// fallbackReason marks a section that degraded from the agentic loop to this fixed call.
function buildAgentRunSummary(
  providerCallCount: number,
  redactedCount: number,
  stopReason: string,
  fallbackReason?: string
): Record<string, unknown> {
  return {
    strategy: "fixed",
    rounds: providerCallCount,
    stopReason,
    ...(fallbackReason === undefined ? {} : { fallbackReason }),
    ...(redactedCount > 0 ? { noEvidenceReasonRedactions: redactedCount } : {})
  };
}

// Rebuilds a replay outcome from a durable succeeded section step without any provider call.
function buildReplayOutcome(section: ProfileSection, outputSummary: Record<string, unknown>): SectionExtractionOutcome {
  const sectionStatus = outputSummary.sectionStatus === "empty_no_evidence" ? "empty_no_evidence" : "extracted";
  return {
    section,
    sectionStatus,
    observationCount: readNonNegativeInt(outputSummary.observationCount),
    warningCount: readNonNegativeInt(outputSummary.warningCount),
    providerCallCount: 0,
    replayed: true
  };
}

// Derives the deterministic per-section request hash from the run-level prepared-input hash.
function deriveSectionRequestHash(runRequestHash: string, section: ProfileSection): string {
  return createHash("sha256").update(`${runRequestHash}:${section}`).digest("hex");
}

// Collapses per-section outcomes into the contracts section-status map.
function buildSectionStatusMap(outcomes: SectionExtractionOutcome[]): ProfileBuildSectionStatusMap {
  const map: ProfileBuildSectionStatusMap = {};
  for (const outcome of outcomes) {
    map[outcome.section] = outcome.sectionStatus;
  }

  return map;
}

// Returns true for the two failed_* section statuses that drive carry-forward and completed_partial.
export function isFailedSectionStatus(status: ProfileBuildSectionStatus | undefined): boolean {
  return status === "failed_provider" || status === "failed_validation";
}

// Returns true when any section in the map is in a failed_* state (retention must then be skipped).
export function hasFailedSection(sectionStatuses: ProfileBuildSectionStatusMap): boolean {
  return Object.values(sectionStatuses).some((status) => isFailedSectionStatus(status));
}

// Counts total observations across all emitted signals.
function countEmitObservations(emit: ProfileSectionExtractionEmit): number {
  return (emit.signals ?? []).reduce((sum, signal) => sum + signal.observations.length, 0);
}

// Clamps the requested concurrency to at least one worker.
function normalizeSectionConcurrency(requested: number | undefined): number {
  if (requested === undefined || !Number.isInteger(requested) || requested < 1) {
    return defaultSectionConcurrency;
  }

  return requested;
}

// Runs the mapper over items with a bounded worker pool, preserving input order in the result.
async function runWithConcurrency<T, R>(items: readonly T[], limit: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(limit, items.length);
  const workers = Array.from({ length: workerCount }, async () => {
    for (;;) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) {
        return;
      }
      const item = items[index] as T;
      results[index] = await mapper(item);
    }
  });
  await Promise.all(workers);

  return results;
}

// Requires the source index for a message that must belong to the run's selected sources.
function requireSourceIndex(sourceIndexMap: Map<string, number>, sourceDocumentId: string): number {
  const sourceIndex = sourceIndexMap.get(sourceDocumentId);
  if (sourceIndex === undefined) {
    throw new WorkerFinalInvariantError(`Extraction message references source '${sourceDocumentId}' outside the build run scope.`);
  }

  return sourceIndex;
}

// Reads a non-negative integer from an untyped durable summary value.
function readNonNegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0;
}

// Returns a redacted provider or parser error message for trace storage.
function redactSectionError(error: unknown): string {
  if (error instanceof ProfileExtractionProviderError || error instanceof Error) {
    return error.message.slice(0, 300);
  }

  return String(error).slice(0, 300);
}
