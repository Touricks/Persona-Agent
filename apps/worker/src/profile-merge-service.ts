// Profile Build merge (LLM decisions with deterministic fallback), version-save, retention, and final trace orchestration.
// B6a memory-cadence: the section-scoped merge mechanics (relationship file-style pending entries,
// dialogue/decision example absorption, role_profile capped revisions, deterministic text dedup) live in
// ./profile-merge-sections; this file keeps the document-level orchestration — changedSections
// aggregation, model section summaries, hashing, sorting, save/retention/trace — and the two runtimes.
import { createHash } from "node:crypto";
import {
  personaDocumentSchema,
  personaDocumentVersion,
  profileMergeModelOutputSchema,
  type PersonaDocument,
  type ProfileBuildSectionStatusMap,
  type ProfileMergeDecision,
  type ProfileMergeModelOutput,
  type ProfileSection,
  type RetentionCleanupResult,
  type SavePersonaVersionResult
} from "@persona-memory/contracts";
import { getProviderResponseSchema, getToolSurface, resolveActivePrompt } from "@persona-memory/ai";
import {
  ProfileBuildRepository,
  ProfileBuildRepositoryError,
  type FinalizeProfileBuildTraceResult,
  type ProfileMergeTargetInput
} from "@persona-memory/db";
import type { PersonaEmbeddingIndexer, PersonaEmbeddingIndexSummary } from "./persona-embedding-indexer";
import { WorkerFinalInvariantError } from "./errors";
import { ProfileMergeProviderError, truncationRetryMaxOutputTokens, type ProfileMergeProvider } from "./profile-merge-provider";
import {
  applySectionDecisions,
  createMergeApplyContext,
  deriveMergeScope,
  finalizeDecisionRecords,
  finalizeRelationshipEntries,
  finalizeTopicEntries,
  hashId,
  normalizeMergeText,
  normalizeTopicKey,
  parseRecord,
  renderObservationForModel,
  renderSectionForMerge,
  resolveRelationshipCounterpartRoleId,
  uniqueStrings,
  type MergeRenderScope,
  type ResolvedMergeObservation,
  type SectionDecisionInput
} from "./profile-merge-sections";

// ADR-019 v12 bumps both merge policy versions (B6a precedent) so trace rows never mix the v11
// bucket semantics with the v12 append-layered topic/decision semantics.
const mergePolicyVersion = "deterministic-profile-merge.phase6.v2";
const llmMergePolicyVersion = "llm-profile-merge.phase6.v2";
const mergeSurfaceId = "profile.merge.patch.v1";
const mergeDecisionOutputSchemaId = "schema.profile.merge.decision.output.v2";

export type ProfileMergeRuntime = "llm" | "deterministic";

export type ProfileMergeStrategy = "llm" | "deterministic" | "deterministic_fallback";

export interface RunProfileMergeAndVersionInput {
  repository: ProfileBuildRepository;
  workspaceId: string;
  profileBuildRunId: string;
  provider?: ProfileMergeProvider;
  runtime?: ProfileMergeRuntime;
  // ADR-018/E4: post-save synchronous embedding indexer; absent when EMBEDDING_*/QDRANT_URL are
  // not configured. Indexing failure is non-fatal — the final trace records a pending summary.
  embeddingIndexer?: PersonaEmbeddingIndexer;
  // Per-section terminal statuses from the extraction phase (B4): threaded into trace finalization
  // so the run status upgrades to completed_partial/failed per the B3 decision table.
  sectionStatuses?: ProfileBuildSectionStatusMap;
  // False when any section is failed_* — retention discard must then be skipped so failed domains
  // keep their sources for the debug window (handler skip + repository guard double insurance).
  retentionAllowed?: boolean;
}

export interface ProfileMergeTargetResult {
  acceptedObservationCount: number;
  changedSections: ProfileSection[];
  completedNoDelta: boolean;
  documentCandidateHash?: string;
  fallbackReason?: string;
  mergePolicyVersion: string;
  mergeStrategy: ProfileMergeStrategy;
  rejectedObservationCount: number;
  savedCommitId?: string;
  targetRoleId: string;
  warnings: string[];
}

export interface RunProfileMergeAndVersionResult {
  finalTrace: FinalizeProfileBuildTraceResult;
  mergeResults: ProfileMergeTargetResult[];
  retention: RetentionCleanupResult;
  saveResults: SavePersonaVersionResult[];
}

interface DeterministicMergeResult {
  changedSections: ProfileSection[];
  document: PersonaDocument;
  documentCandidateHash: string;
  hasDelta: boolean;
  // Tone patterns touched by this build (ADR-019 B2): flows into profileChangeSummary so the
  // save-time NL block renderer can mark the recent-tone tier without any document schema change.
  recentTonePatternIds: string[];
  warnings: string[];
}

// Runs deterministic merge, PersonaVersion save, retention cleanup, and final trace writing for one build run.
export async function runProfileMergeAndVersion(input: RunProfileMergeAndVersionInput): Promise<RunProfileMergeAndVersionResult> {
  try {
    const run = await input.repository.getProfileBuildRun({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId
    });
    const existingSaveStep = await input.repository.getProfileBuildStep({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      stepName: "save_persona_version"
    });
    const mergeResults: ProfileMergeTargetResult[] = [];
    const saveResults: SavePersonaVersionResult[] = [];
    const embeddingIndexSummaries: PersonaEmbeddingIndexSummary[] = [];

    if (existingSaveStep?.status === "succeeded" || existingSaveStep?.status === "skipped") {
      mergeResults.push(buildMergeResultFromSaveStep(run.targetRoleIds[0] ?? "target_unknown", existingSaveStep.outputSummary));
    } else {
      await input.repository.markProfileBuildStepRunning({
        workspaceId: input.workspaceId,
        profileBuildRunId: input.profileBuildRunId,
        stepName: "merge_profile_patch"
      });
      for (const targetRoleId of run.targetRoleIds) {
        const targetInput = await input.repository.getProfileMergeInput({
          workspaceId: input.workspaceId,
          profileBuildRunId: input.profileBuildRunId,
          targetRoleId
        });
        const computation = await computeTargetMerge(input, targetRoleId, targetInput);
        const mergeResult = computation.mergeResult;
        await input.repository.markProfileBuildMergeSucceeded({
          workspaceId: input.workspaceId,
          profileBuildRunId: input.profileBuildRunId,
          targetRoleId,
          verifiedObservationCount: targetInput.acceptedObservations.length,
          changedSections: mergeResult.changedSections,
          documentCandidateHash: mergeResult.documentCandidateHash,
          mergeSummary: buildTargetMergeSummary(targetInput, computation),
          warnings: mergeResult.warnings
        });

        if (!mergeResult.hasDelta) {
          mergeResults.push({
            targetRoleId,
            acceptedObservationCount: targetInput.acceptedObservations.length,
            rejectedObservationCount: targetInput.rejectedObservationCount,
            changedSections: [],
            completedNoDelta: true,
            documentCandidateHash: mergeResult.documentCandidateHash,
            mergeStrategy: computation.mergeStrategy,
            ...(computation.fallbackReason === undefined ? {} : { fallbackReason: computation.fallbackReason }),
            mergePolicyVersion: computation.mergePolicyVersion,
            warnings: mergeResult.warnings
          });
          continue;
        }

        await input.repository.markProfileBuildStepRunning({
          workspaceId: input.workspaceId,
          profileBuildRunId: input.profileBuildRunId,
          stepName: "save_persona_version"
        });
        const saveResult = await input.repository.savePersonaVersion({
          workspaceId: input.workspaceId,
          profileBuildRunId: input.profileBuildRunId,
          targetRoleId,
          // 094 R6: defer the run terminal-status write to the post-loop aggregate below so a double-target
          // run stays running after target①'s save (persisting version/head/blocks/trace is still per target).
          finalizeRunStatus: false,
          documentVersion: personaDocumentVersion,
          personaDocument: mergeResult.document,
          sourceManifest: {
            profileBuildRunId: input.profileBuildRunId,
            sourceDocumentIds: run.sourceDocumentIds,
            acceptedObservationIds: targetInput.acceptedObservations.map((observation) => observation.observationRecordId),
            mergePolicyVersion: computation.mergePolicyVersion,
            mergeStrategy: computation.mergeStrategy
          },
          profileChangeSummary: {
            profileBuildRunId: input.profileBuildRunId,
            targetRoleId,
            changedSections: mergeResult.changedSections,
            acceptedObservationCount: targetInput.acceptedObservations.length,
            rejectedObservationCount: targetInput.rejectedObservationCount,
            mergePolicyVersion: computation.mergePolicyVersion,
            mergeStrategy: computation.mergeStrategy,
            ...(computation.fallbackReason === undefined ? {} : { fallbackReason: computation.fallbackReason }),
            recentTonePatternIds: mergeResult.recentTonePatternIds,
            warnings: mergeResult.warnings
          }
        });
        saveResults.push(saveResult);
        // ADR-018/E4: synchronous entry-level embedding indexing after a real commit; NON-FATAL —
        // failures record a pending summary for the backfill/reconcile CLI. completed_no_delta
        // saves have no new commit and are skipped.
        if (saveResult.commit !== undefined) {
          const commitId = saveResult.commit.id;
          if (input.embeddingIndexer === undefined) {
            embeddingIndexSummaries.push({
              targetRoleId,
              personaCommitId: commitId,
              status: "pending",
              reason: "embedding_runtime_not_configured"
            });
          } else {
            try {
              embeddingIndexSummaries.push(
                await input.embeddingIndexer.indexCommit({
                  workspaceId: input.workspaceId,
                  targetRoleId,
                  personaCommitId: commitId,
                  document: { ...mergeResult.document, personaCommitId: commitId }
                })
              );
            } catch (error) {
              embeddingIndexSummaries.push({
                targetRoleId,
                personaCommitId: commitId,
                status: "pending",
                reason: error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200)
              });
            }
          }
        }
        mergeResults.push({
          targetRoleId,
          acceptedObservationCount: targetInput.acceptedObservations.length,
          rejectedObservationCount: targetInput.rejectedObservationCount,
          changedSections: mergeResult.changedSections,
          completedNoDelta: saveResult.status === "completed_no_delta",
          documentCandidateHash: saveResult.documentHash ?? mergeResult.documentCandidateHash,
          ...(saveResult.commit === undefined ? {} : { savedCommitId: saveResult.commit.id }),
          mergeStrategy: computation.mergeStrategy,
          ...(computation.fallbackReason === undefined ? {} : { fallbackReason: computation.fallbackReason }),
          mergePolicyVersion: computation.mergePolicyVersion,
          warnings: mergeResult.warnings
        });
      }
    }

    // 094 R6 aggregate terminal-status write: after every target is merged/saved (or reconstructed on
    // redelivery), write the run terminal status exactly once — any real commit → completed, otherwise
    // (every target no-delta) → completed_no_delta. This keeps the terminal → retention → write_trace
    // order intact (retention asserts a completed run) and, being idempotent (updateProfileBuildRunFinalStatus
    // admits completed→completed), stays crash-redelivery safe.
    await finalizeAggregateRunStatus(input, run, mergeResults);

    const retention = await getOrRunRetentionCleanup(
      input.repository,
      input.workspaceId,
      input.profileBuildRunId,
      input.retentionAllowed ?? true
    );
    await input.repository.markProfileBuildStepRunning({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      stepName: "write_trace"
    });
    const finalTrace = await input.repository.finalizeProfileBuildTrace({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      summary: buildFinalTraceSummary({
        profileBuildRunId: input.profileBuildRunId,
        mergeResults,
        saveResults,
        retention,
        embeddingIndexSummaries
      }),
      ...(input.sectionStatuses === undefined ? {} : { sectionStatuses: input.sectionStatuses })
    });

    return { finalTrace, mergeResults, saveResults, retention };
  } catch (error) {
    if (error instanceof ProfileBuildRepositoryError) {
      throw new WorkerFinalInvariantError(error.message);
    }

    throw error;
  }
}

// Writes the run terminal status once from the aggregated per-target results (094 R6). A target that
// produced a real new commit (not completedNoDelta) finalizes the run as completed; when every target is
// no-delta the run finalizes as completed_no_delta (reusing completeProfileBuildNoDelta so the skipped
// save trace stays present for redelivery). Both writes are idempotent, so a crash-redelivery that
// re-reaches this after the terminal write already landed is a no-op re-finalize.
async function finalizeAggregateRunStatus(
  input: RunProfileMergeAndVersionInput,
  run: { targetRoleIds: string[] },
  mergeResults: ProfileMergeTargetResult[]
): Promise<void> {
  const committedTargetRoleIds = mergeResults.filter((result) => !result.completedNoDelta).map((result) => result.targetRoleId);
  if (committedTargetRoleIds.length > 0) {
    await input.repository.finalizeProfileBuildRunCompleted({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      resultSummary: {
        profileBuildRunId: input.profileBuildRunId,
        status: "completed",
        mergePolicyVersion: mergeResults[0]?.mergePolicyVersion ?? mergePolicyVersion,
        mergeStrategies: mergeResults.map((result) => result.mergeStrategy),
        committedTargetRoleIds,
        completedNoDeltaTargets: mergeResults.filter((result) => result.completedNoDelta).map((result) => result.targetRoleId)
      }
    });
    return;
  }

  const noDeltaTarget = mergeResults[0];
  await input.repository.completeProfileBuildNoDelta({
    workspaceId: input.workspaceId,
    profileBuildRunId: input.profileBuildRunId,
    targetRoleId: noDeltaTarget?.targetRoleId ?? run.targetRoleIds[0] ?? "target_unknown",
    reason: "no_valid_delta",
    resultSummary: {
      profileBuildRunId: input.profileBuildRunId,
      status: "completed_no_delta",
      mergePolicyVersion: noDeltaTarget?.mergePolicyVersion ?? mergePolicyVersion,
      mergeStrategies: mergeResults.map((result) => result.mergeStrategy),
      completedNoDeltaTargets: mergeResults.map((result) => result.targetRoleId)
    }
  });
}

interface TargetMergeComputation {
  mergeResult: DeterministicMergeResult;
  mergeStrategy: ProfileMergeStrategy;
  fallbackReason?: string;
  mergePolicyVersion: string;
  llmReplay?: Record<string, unknown>;
}

interface LlmMergeContext {
  observations: ResolvedMergeObservation[];
  excludedWarnings: string[];
}

// Computes one target's merge result via the configured runtime with deterministic fallback on any model failure.
async function computeTargetMerge(
  input: RunProfileMergeAndVersionInput,
  targetRoleId: string,
  targetInput: ProfileMergeTargetInput
): Promise<TargetMergeComputation> {
  if (input.runtime !== "llm" || input.provider === undefined) {
    return {
      mergeResult: mergeVerifiedObservations(targetInput),
      mergeStrategy: "deterministic",
      mergePolicyVersion
    };
  }

  const replayed = await replayPersistedMergeDecisions(input, targetRoleId, targetInput);
  if (replayed !== undefined) {
    return replayed;
  }

  const registry = resolveMergeRegistry();
  const context = buildLlmMergeContext(targetInput);
  const providerInput = buildProviderMergeInput(targetInput, context);
  const requestHash = `sha256:${hashId(stableStringify(providerInput))}`;
  const redactedRequest = {
    observationCount: context.observations.length,
    excludedObservationCount: context.excludedWarnings.length,
    requestHash
  };

  let modelOutput: ProfileMergeModelOutput | undefined;
  let lastFallbackReason = "provider_error:unknown";
  // 094 S1 truncation stop-loss: attempt 1 uses the provider default budget; when it truncates (provider
  // status=incomplete) a byte-identical replay would fail identically, so the next attempt escalates
  // max_output_tokens. Non-truncation failures leave this undefined so the retry keeps the same params.
  let nextMaxOutputTokens: number | undefined;
  for (let attempt = 1; attempt <= 2 && modelOutput === undefined; attempt += 1) {
    try {
      const response = await input.provider.generateProfileMergeDecisions({
        systemPrompt: registry.prompt.systemPrompt,
        taskPrompt: registry.prompt.taskPrompt,
        jsonSchemaId: registry.outputSchema.schemaId,
        jsonSchema: registry.outputSchema.jsonSchema,
        policyVersion: registry.surface.policyVersion,
        promptTemplateId: registry.prompt.promptTemplateId,
        providerInput,
        providerSurfaceId: registry.surface.surfaceId,
        ...(nextMaxOutputTokens === undefined ? {} : { maxOutputTokens: nextMaxOutputTokens })
      });
      const parsed = profileMergeModelOutputSchema.safeParse(response.parsedJson);
      if (!parsed.success) {
        const rejectionReason = parsed.error.issues[0]?.message ?? "Merge decision output failed contract parsing.";
        await input.repository.recordProfileMergeProviderTrace({
          workspaceId: input.workspaceId,
          profileBuildRunId: input.profileBuildRunId,
          targetRoleId,
          providerSurfaceId: registry.surface.surfaceId,
          promptTemplateId: registry.prompt.promptTemplateId,
          jsonSchemaId: registry.outputSchema.schemaId,
          policyVersion: registry.surface.policyVersion,
          requestHash,
          redactedRequest: { ...redactedRequest, attempt },
          parseStatus: "rejected",
          rejectionReason,
          modelRef: response.modelRef,
          redactedResponse: response.redactedResponse,
          latencyMs: response.latencyMs,
          ...(response.tokenUsage === undefined ? {} : { tokenUsage: response.tokenUsage })
        });
        lastFallbackReason = `schema_rejected:${rejectionReason}`;
        continue;
      }
      await input.repository.recordProfileMergeProviderTrace({
        workspaceId: input.workspaceId,
        profileBuildRunId: input.profileBuildRunId,
        targetRoleId,
        providerSurfaceId: registry.surface.surfaceId,
        promptTemplateId: registry.prompt.promptTemplateId,
        jsonSchemaId: registry.outputSchema.schemaId,
        policyVersion: registry.surface.policyVersion,
        requestHash,
        redactedRequest: { ...redactedRequest, attempt },
        parseStatus: "parsed",
        redactedResponse: {
          ...response.redactedResponse,
          decisionCount: parsed.data.decisions.length,
          sectionSummaryCount: parsed.data.sectionSummaries?.length ?? 0
        },
        modelRef: response.modelRef,
        latencyMs: response.latencyMs,
        ...(response.tokenUsage === undefined ? {} : { tokenUsage: response.tokenUsage })
      });
      modelOutput = parsed.data;
    } catch (error) {
      if (error instanceof ProfileBuildRepositoryError) {
        throw error;
      }
      const failureReason = redactMergeError(error);
      await input.repository.recordProfileMergeProviderTrace({
        workspaceId: input.workspaceId,
        profileBuildRunId: input.profileBuildRunId,
        targetRoleId,
        providerSurfaceId: registry.surface.surfaceId,
        promptTemplateId: registry.prompt.promptTemplateId,
        jsonSchemaId: registry.outputSchema.schemaId,
        policyVersion: registry.surface.policyVersion,
        requestHash,
        redactedRequest: { ...redactedRequest, attempt },
        parseStatus: "failed",
        rejectionReason: failureReason
      });
      lastFallbackReason = `provider_error:${failureReason}`;
      // Only a truncation escalates the next attempt's budget; other provider errors retry unchanged.
      if (error instanceof ProfileMergeProviderError && error.truncated) {
        nextMaxOutputTokens = truncationRetryMaxOutputTokens;
      }
    }
  }
  if (modelOutput === undefined) {
    return buildFallbackComputation(targetInput, lastFallbackReason);
  }

  const mergeResult = applyMergeDecisions(targetInput, context, modelOutput);
  return {
    mergeResult,
    mergeStrategy: "llm",
    mergePolicyVersion: llmMergePolicyVersion,
    llmReplay: {
      modelOutput,
      promptTemplateId: registry.prompt.promptTemplateId,
      jsonSchemaId: registry.outputSchema.schemaId,
      requestHash
    }
  };
}

// Replays persisted merge decisions after redelivery so the model is called at most once per run target.
async function replayPersistedMergeDecisions(
  input: RunProfileMergeAndVersionInput,
  targetRoleId: string,
  targetInput: ProfileMergeTargetInput
): Promise<TargetMergeComputation | undefined> {
  const mergeStep = await input.repository.getProfileBuildStep({
    workspaceId: input.workspaceId,
    profileBuildRunId: input.profileBuildRunId,
    stepName: "merge_profile_patch"
  });
  if (mergeStep?.status !== "succeeded") {
    return undefined;
  }
  const summary = parseRecord(mergeStep.outputSummary.mergeSummary);
  if (summary.targetRoleId !== targetRoleId || summary.mergeStrategy !== "llm") {
    return undefined;
  }
  const replay = parseRecord(summary.llmReplay);
  const parsedOutput = profileMergeModelOutputSchema.safeParse(replay.modelOutput);
  if (!parsedOutput.success) {
    return undefined;
  }

  const context = buildLlmMergeContext(targetInput);
  return {
    mergeResult: applyMergeDecisions(targetInput, context, parsedOutput.data),
    mergeStrategy: "llm",
    mergePolicyVersion: llmMergePolicyVersion,
    llmReplay: { ...replay, modelOutput: parsedOutput.data, replayed: true }
  };
}

// Builds a deterministic fallback computation with a redacted fallback reason.
function buildFallbackComputation(targetInput: ProfileMergeTargetInput, fallbackReason: string): TargetMergeComputation {
  return {
    mergeResult: mergeVerifiedObservations(targetInput),
    mergeStrategy: "deterministic_fallback",
    fallbackReason: fallbackReason.slice(0, 300),
    mergePolicyVersion
  };
}

// Resolves required registry entries for the LLM merge decision call.
function resolveMergeRegistry(): {
  surface: NonNullable<ReturnType<typeof getToolSurface>>;
  prompt: ReturnType<typeof resolveActivePrompt>;
  outputSchema: NonNullable<ReturnType<typeof getProviderResponseSchema>>;
} {
  const surface = getToolSurface(mergeSurfaceId);
  if (surface === undefined || surface.promptTemplateId === undefined) {
    throw new WorkerFinalInvariantError("Profile merge surface registry entry is missing its prompt binding.");
  }
  let prompt: ReturnType<typeof resolveActivePrompt>;
  try {
    prompt = resolveActivePrompt(mergeSurfaceId);
  } catch (error) {
    throw new WorkerFinalInvariantError(error instanceof Error ? error.message : "Profile merge prompt registry entry is missing.");
  }
  const outputSchema = getProviderResponseSchema(mergeDecisionOutputSchemaId);
  if (outputSchema === undefined) {
    throw new WorkerFinalInvariantError("Profile merge decision schema registry entry is missing.");
  }

  return { surface, prompt, outputSchema };
}

// Resolves relationship counterparts up front and excludes unresolvable observations before the model call.
function buildLlmMergeContext(targetInput: ProfileMergeTargetInput): LlmMergeContext {
  const document = cloneOrCreateDocument(targetInput);
  const excludedWarnings: string[] = [];
  const observations: ResolvedMergeObservation[] = [];

  for (const observation of targetInput.acceptedObservations) {
    if (observation.targetRoleId !== document.targetRoleId || observation.verification.validationStatus !== "accepted") {
      continue;
    }
    if (observation.section === "relationship_memory") {
      const counterpartRoleId = resolveRelationshipCounterpartRoleId(document, observation, targetInput.counterpartCandidates, excludedWarnings);
      if (counterpartRoleId === undefined) {
        continue;
      }
      observations.push({ observation, counterpartRoleId });
      continue;
    }
    observations.push({ observation });
  }

  return { observations, excludedWarnings };
}

// Builds the provider merge input payload with itemId-labeled document content and resolved observations.
function buildProviderMergeInput(targetInput: ProfileMergeTargetInput, context: LlmMergeContext): Record<string, unknown> {
  const document = cloneOrCreateDocument(targetInput);
  const scope = deriveMergeScope(context.observations);
  return {
    profileBuildRunId: targetInput.run.id,
    targetRoleId: targetInput.targetRoleId,
    currentDocument: renderDocumentForModel(document, scope),
    observations: context.observations.map(renderObservationForModel),
    outputContract:
      "Return { decisions, sectionSummaries?, warnings? }. One decision per observationRecordId. Copy observationRecordId and targetItemId exactly. Do not return the document, backend ids you were not given, evidence refs, or status fields."
  };
}

// Renders the current PersonaDocument for the model by composing the per-section RAG-seam renderers.
function renderDocumentForModel(document: PersonaDocument, scope: MergeRenderScope): Record<string, unknown> {
  return {
    roleProfile: renderSectionForMerge(document, "role_profile", scope),
    dialogueStyleProfile: renderSectionForMerge(document, "dialogue_style", scope),
    decisionActionProfile: renderSectionForMerge(document, "decision_action", scope),
    relationshipMemories: renderSectionForMerge(document, "relationship_memory", scope),
    topicMemories: renderSectionForMerge(document, "topic_memory", scope)
  };
}

// Applies validated model merge decisions to the document, section by section, with deterministic caps
// and degradation. Document-level concerns (changedSections aggregation, relationship finalize, model
// section summaries, hash, sort) stay here; the per-section mechanics live in the sections module.
function applyMergeDecisions(
  targetInput: ProfileMergeTargetInput,
  context: LlmMergeContext,
  modelOutput: ProfileMergeModelOutput
): DeterministicMergeResult {
  const document = cloneOrCreateDocument(targetInput);
  const ctx = createMergeApplyContext(targetInput, context.excludedWarnings);
  const changedSections = new Set<ProfileSection>();
  const decisionsById = new Map<string, ProfileMergeDecision>();
  const knownObservationIds = new Set(context.observations.map((resolved) => resolved.observation.observationRecordId));

  for (const decision of modelOutput.decisions) {
    if (!knownObservationIds.has(decision.observationRecordId)) {
      ctx.warnings.push(`merge decision ignored for unknown observation ${decision.observationRecordId}`);
      continue;
    }
    if (decisionsById.has(decision.observationRecordId)) {
      ctx.warnings.push(`duplicate merge decision ignored for observation ${decision.observationRecordId}`);
      continue;
    }
    decisionsById.set(decision.observationRecordId, decision);
  }

  const inputsBySection = new Map<ProfileSection, SectionDecisionInput[]>();
  for (const resolved of context.observations) {
    const decision = decisionsById.get(resolved.observation.observationRecordId);
    if (decision === undefined) {
      ctx.warnings.push(`merge decision missing for observation ${resolved.observation.observationRecordId}; applied deterministically`);
    }
    const sectionInput: SectionDecisionInput = {
      observation: resolved.observation,
      ...(resolved.counterpartRoleId === undefined ? {} : { counterpartRoleId: resolved.counterpartRoleId }),
      ...(decision === undefined ? {} : { decision })
    };
    const list = inputsBySection.get(resolved.observation.section) ?? [];
    list.push(sectionInput);
    inputsBySection.set(resolved.observation.section, list);
  }

  for (const [section, sectionInputs] of inputsBySection) {
    if (applySectionDecisions(document, section, sectionInputs, ctx)) {
      changedSections.add(section);
    }
  }
  finalizeRelationshipEntries(document, ctx, changedSections);
  finalizeTopicEntries(document, ctx, changedSections);
  finalizeDecisionRecords(document, ctx, changedSections);

  for (const modelWarning of modelOutput.warnings ?? []) {
    ctx.warnings.push(`model: ${normalizeMergeText(modelWarning)}`);
  }
  const modelSummarySections = applyModelSectionSummaries(
    document,
    modelOutput.sectionSummaries ?? [],
    changedSections,
    ctx.touchedCounterparts,
    ctx.touchedTopics,
    ctx.warnings
  );
  refreshChangedDeterministicSummaries(document, changedSections, modelSummarySections);
  sortDocumentCollections(document);

  const documentCandidateHash = hashPersonaDocumentContent(document);
  const previousHash = targetInput.previousDocument === undefined ? undefined : hashPersonaDocumentContent(targetInput.previousDocument);
  const personaCommitId = `persona_commit_${hashId(`${targetInput.run.id}:${targetInput.targetRoleId}:${documentCandidateHash}`)}`;
  const finalDocument = personaDocumentSchema.parse({ ...document, personaCommitId });

  return {
    document: finalDocument,
    documentCandidateHash,
    changedSections: [...changedSections].sort(),
    hasDelta: context.observations.length > 0 && documentCandidateHash !== previousHash && changedSections.size > 0,
    recentTonePatternIds: [...ctx.touchedTonePatternIds].sort(),
    warnings: ctx.warnings
  };
}

// Applies model section summaries only to sections changed by non-duplicate decisions. Relationship
// and topic summaries override the currentSummary and only for counterparts/topics changed this build
// (the touched guards keep untouched file-style memories byte-identical for completed_no_delta).
function applyModelSectionSummaries(
  document: PersonaDocument,
  sectionSummaries: NonNullable<ProfileMergeModelOutput["sectionSummaries"]>,
  changedSections: ReadonlySet<ProfileSection>,
  touchedCounterparts: ReadonlySet<string>,
  touchedTopics: ReadonlySet<string>,
  warnings: string[]
): Set<ProfileSection> {
  const applied = new Set<ProfileSection>();
  for (const sectionSummary of sectionSummaries) {
    if (!changedSections.has(sectionSummary.section)) {
      warnings.push(`model section summary ignored for unchanged section ${sectionSummary.section}`);
      continue;
    }
    const summaryText = normalizeMergeText(sectionSummary.summary);
    if (sectionSummary.section === "role_profile") {
      document.roleProfile.summary = summaryText;
      applied.add("role_profile");
      continue;
    }
    if (sectionSummary.section === "dialogue_style") {
      document.dialogueStyleProfile.summary = summaryText;
      applied.add("dialogue_style");
      continue;
    }
    if (sectionSummary.section === "decision_action") {
      document.decisionActionProfile.currentSummary = summaryText;
      applied.add("decision_action");
      continue;
    }
    if (sectionSummary.section === "relationship_memory") {
      const counterpartRoleId = sectionSummary.counterpartRoleId;
      if (counterpartRoleId === undefined || !touchedCounterparts.has(counterpartRoleId)) {
        warnings.push(`model relationship summary ignored for unchanged counterpart ${counterpartRoleId ?? "missing"}`);
        continue;
      }
      const memory = document.relationshipMemories.find((entry) => entry.counterpartRoleId === counterpartRoleId);
      if (memory === undefined) {
        warnings.push(`model relationship summary ignored for unknown counterpart ${counterpartRoleId}`);
        continue;
      }
      memory.currentSummary = summaryText;
      applied.add("relationship_memory");
      continue;
    }
    const topicKey = sectionSummary.topicKey === undefined ? undefined : normalizeTopicKey(sectionSummary.topicKey);
    if (topicKey === undefined || !touchedTopics.has(topicKey)) {
      warnings.push(`model topic summary ignored for unchanged topic ${sectionSummary.topicKey ?? "missing"}`);
      continue;
    }
    const memory = document.topicMemories.find((entry) => entry.normalizedTopic === topicKey);
    if (memory === undefined) {
      warnings.push(`model topic summary ignored for unknown topic ${sectionSummary.topicKey ?? "missing"}`);
      continue;
    }
    memory.currentSummary = summaryText;
    applied.add("topic_memory");
  }

  return applied;
}

// Refreshes deterministic count summaries only for changed sections the model did not summarize.
function refreshChangedDeterministicSummaries(
  document: PersonaDocument,
  changedSections: ReadonlySet<ProfileSection>,
  modelSummarySections: ReadonlySet<ProfileSection>
): void {
  if (changedSections.has("role_profile") && !modelSummarySections.has("role_profile")) {
    const count =
      document.roleProfile.identityFacts.length +
      document.roleProfile.valuesAndMotivations.length +
      document.roleProfile.preferencesAndBoundaries.length;
    document.roleProfile.summary = count === 0 ? "No verified role profile observations yet." : `${count} verified role profile observation(s).`;
  }
  if (changedSections.has("dialogue_style") && !modelSummarySections.has("dialogue_style")) {
    const count =
      document.dialogueStyleProfile.tonePatterns.length +
      document.dialogueStyleProfile.expressionPatterns.length +
      document.dialogueStyleProfile.repairAndBoundaryPatterns.length;
    document.dialogueStyleProfile.summary = count === 0 ? "No verified dialogue style observations yet." : `${count} verified dialogue style observation(s).`;
  }
  // decision_action needs no refresh here: finalizeDecisionRecords already writes its deterministic
  // count summary whenever records were appended this build (the flat list has no bucket counts).
}

// Sorts relationship, topic, and decision collections for stable hashing without touching summaries.
function sortDocumentCollections(document: PersonaDocument): void {
  document.relationshipMemories = document.relationshipMemories.sort((left, right) => left.counterpartRoleId.localeCompare(right.counterpartRoleId));
  document.topicMemories = document.topicMemories.sort((left, right) => left.topicKey.localeCompare(right.topicKey));
  document.decisionActionProfile.records = document.decisionActionProfile.records.sort(
    (left, right) => left.importOrdinal - right.importOrdinal || left.entryId.localeCompare(right.entryId)
  );
}

// Redacts provider or parsing errors for fallback reasons and trace rows.
function redactMergeError(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 300);
}

// Builds a PersonaDocument candidate from accepted backend-owned observation records only.
function mergeVerifiedObservations(input: ProfileMergeTargetInput): DeterministicMergeResult {
  const document = cloneOrCreateDocument(input);
  const ctx = createMergeApplyContext(input, []);
  const changedSections = new Set<ProfileSection>();
  const inputsBySection = new Map<ProfileSection, SectionDecisionInput[]>();

  for (const observation of input.acceptedObservations) {
    if (observation.targetRoleId !== document.targetRoleId || observation.verification.validationStatus !== "accepted") {
      continue;
    }
    const list = inputsBySection.get(observation.section) ?? [];
    list.push({ observation });
    inputsBySection.set(observation.section, list);
  }

  for (const [section, sectionInputs] of inputsBySection) {
    if (applySectionDecisions(document, section, sectionInputs, ctx)) {
      changedSections.add(section);
    }
  }
  finalizeRelationshipEntries(document, ctx, changedSections);
  finalizeTopicEntries(document, ctx, changedSections);
  finalizeDecisionRecords(document, ctx, changedSections);

  refreshDocumentSummaries(document);
  const documentCandidateHash = hashPersonaDocumentContent(document);
  const previousHash = input.previousDocument === undefined ? undefined : hashPersonaDocumentContent(input.previousDocument);
  const personaCommitId = `persona_commit_${hashId(`${input.run.id}:${input.targetRoleId}:${documentCandidateHash}`)}`;
  const finalDocument = personaDocumentSchema.parse({ ...document, personaCommitId });

  return {
    document: finalDocument,
    documentCandidateHash,
    changedSections: [...changedSections].sort(),
    hasDelta: input.acceptedObservations.length > 0 && documentCandidateHash !== previousHash && changedSections.size > 0,
    recentTonePatternIds: [...ctx.touchedTonePatternIds].sort(),
    warnings: ctx.warnings
  };
}

// Creates an editable document clone or a new empty five-domain document shell.
function cloneOrCreateDocument(input: ProfileMergeTargetInput): PersonaDocument {
  if (input.previousDocument !== undefined) {
    return personaDocumentSchema.parse(JSON.parse(JSON.stringify(input.previousDocument))) as PersonaDocument;
  }

  return {
    workspaceId: input.run.workspaceId,
    targetRoleId: input.targetRoleId,
    personaCommitId: `persona_commit_pending_${hashId(`${input.run.id}:${input.targetRoleId}`)}`,
    roleProfile: {
      summary: "No verified role profile observations yet.",
      identityFacts: [],
      valuesAndMotivations: [],
      preferencesAndBoundaries: []
    },
    dialogueStyleProfile: {
      summary: "No verified dialogue style observations yet.",
      tonePatterns: [],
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

// Refreshes deterministic section summaries after the deterministic merge. Relationship/topic
// currentSummary and the decision currentSummary are authored by their finalize functions and left
// untouched here; only the two bounded profile domains get count summaries, plus collection sorting.
function refreshDocumentSummaries(document: PersonaDocument): void {
  const roleCount =
    document.roleProfile.identityFacts.length +
    document.roleProfile.valuesAndMotivations.length +
    document.roleProfile.preferencesAndBoundaries.length;
  const dialogueCount =
    document.dialogueStyleProfile.tonePatterns.length +
    document.dialogueStyleProfile.expressionPatterns.length +
    document.dialogueStyleProfile.repairAndBoundaryPatterns.length;

  document.roleProfile.summary = roleCount === 0 ? "No verified role profile observations yet." : `${roleCount} verified role profile observation(s).`;
  document.dialogueStyleProfile.summary =
    dialogueCount === 0 ? "No verified dialogue style observations yet." : `${dialogueCount} verified dialogue style observation(s).`;
  document.relationshipMemories = document.relationshipMemories.sort((left, right) => left.counterpartRoleId.localeCompare(right.counterpartRoleId));
  document.topicMemories = document.topicMemories.sort((left, right) => left.topicKey.localeCompare(right.topicKey));
  document.decisionActionProfile.records = document.decisionActionProfile.records.sort(
    (left, right) => left.importOrdinal - right.importOrdinal || left.entryId.localeCompare(right.entryId)
  );
}

// Builds a trace-safe target merge summary including strategy metadata and replayable LLM output.
function buildTargetMergeSummary(input: ProfileMergeTargetInput, computation: TargetMergeComputation): Record<string, unknown> {
  return {
    targetRoleId: input.targetRoleId,
    acceptedObservationCount: input.acceptedObservations.length,
    rejectedObservationCount: input.rejectedObservationCount,
    changedSections: computation.mergeResult.changedSections,
    documentCandidateHash: computation.mergeResult.documentCandidateHash,
    completedNoDelta: !computation.mergeResult.hasDelta,
    mergePolicyVersion: computation.mergePolicyVersion,
    mergeStrategy: computation.mergeStrategy,
    ...(computation.fallbackReason === undefined ? {} : { fallbackReason: computation.fallbackReason }),
    ...(computation.llmReplay === undefined ? {} : { llmReplay: computation.llmReplay }),
    warnings: computation.mergeResult.warnings
  };
}

// Reconstructs a minimal merge result when duplicate delivery resumes after save.
function buildMergeResultFromSaveStep(targetRoleId: string, outputSummary: Record<string, unknown>): ProfileMergeTargetResult {
  const changedSections = parseStringArray(outputSummary.changedSections).filter(isProfileSection);

  return {
    targetRoleId: typeof outputSummary.targetRoleId === "string" ? outputSummary.targetRoleId : targetRoleId,
    acceptedObservationCount: readNumber(outputSummary.acceptedObservationCount),
    rejectedObservationCount: readNumber(outputSummary.rejectedObservationCount),
    changedSections,
    completedNoDelta: outputSummary.reason === "duplicate_document_hash" || outputSummary.reason === "no_valid_delta",
    ...(typeof outputSummary.documentHash === "string" ? { documentCandidateHash: outputSummary.documentHash } : {}),
    ...(typeof outputSummary.commitId === "string" ? { savedCommitId: outputSummary.commitId } : {}),
    mergeStrategy: readMergeStrategy(outputSummary.mergeStrategy),
    mergePolicyVersion: typeof outputSummary.mergePolicyVersion === "string" ? outputSummary.mergePolicyVersion : mergePolicyVersion,
    warnings: []
  };
}

// Reads a persisted merge strategy value with a deterministic default.
function readMergeStrategy(value: unknown): ProfileMergeStrategy {
  return value === "llm" || value === "deterministic_fallback" ? value : "deterministic";
}

// Runs retention cleanup once, preserving an already persisted retention result on duplicate delivery.
// When retention is not allowed (failed_* sections present), the step is marked skipped instead so the
// sources stay available for the debug window (retain_for_debug_window semantics, Architecture 06 §7).
async function getOrRunRetentionCleanup(
  repository: ProfileBuildRepository,
  workspaceId: string,
  profileBuildRunId: string,
  retentionAllowed: boolean
): Promise<RetentionCleanupResult> {
  const existingRetentionStep = await repository.getProfileBuildStep({
    workspaceId,
    profileBuildRunId,
    stepName: "retention_cleanup"
  });
  if (existingRetentionStep?.status === "succeeded" || existingRetentionStep?.status === "skipped") {
    return {
      workspaceId,
      profileBuildRunId,
      discardedSourceDocumentIds: parseStringArray(existingRetentionStep.outputSummary.discardedSourceDocumentIds),
      redactedCanonicalMessageCount: readNumber(existingRetentionStep.outputSummary.redactedCanonicalMessageCount)
    };
  }

  if (!retentionAllowed) {
    await repository.markRetentionCleanupSkipped({
      workspaceId,
      profileBuildRunId,
      reason: "failed_sections_present"
    });
    return {
      workspaceId,
      profileBuildRunId,
      discardedSourceDocumentIds: [],
      redactedCanonicalMessageCount: 0
    };
  }

  await repository.markProfileBuildStepRunning({ workspaceId, profileBuildRunId, stepName: "retention_cleanup" });
  return repository.cleanupSourceRetentionAfterMerge({ workspaceId, profileBuildRunId });
}

// Builds the final write_trace output summary for Trace Console explainability.
function buildFinalTraceSummary(input: {
  mergeResults: ProfileMergeTargetResult[];
  profileBuildRunId: string;
  retention: RetentionCleanupResult;
  saveResults: SavePersonaVersionResult[];
  embeddingIndexSummaries?: PersonaEmbeddingIndexSummary[];
}): Record<string, unknown> {
  const savedCommitIds = input.saveResults.flatMap((result) => (result.commit === undefined ? [] : [result.commit.id]));
  const headMovementAuditIds = input.saveResults.flatMap((result) =>
    result.headMovementAuditId === undefined ? [] : [result.headMovementAuditId]
  );
  const warnings = input.mergeResults.flatMap((result) => result.warnings);

  return {
    profileBuildRunId: input.profileBuildRunId,
    ...(input.embeddingIndexSummaries === undefined || input.embeddingIndexSummaries.length === 0
      ? {}
      : { embeddingIndex: input.embeddingIndexSummaries }),
    mergePolicyVersion: input.mergeResults[0]?.mergePolicyVersion ?? mergePolicyVersion,
    mergeStrategies: input.mergeResults.map((result) => ({
      targetRoleId: result.targetRoleId,
      mergeStrategy: result.mergeStrategy,
      ...(result.fallbackReason === undefined ? {} : { fallbackReason: result.fallbackReason })
    })),
    candidateCounts: {
      accepted: input.mergeResults.reduce((total, result) => total + result.acceptedObservationCount, 0),
      rejected: input.mergeResults.reduce((total, result) => total + result.rejectedObservationCount, 0)
    },
    mergedTargetRoleIds: input.mergeResults.filter((result) => !result.completedNoDelta).map((result) => result.targetRoleId),
    completedNoDeltaTargets: input.mergeResults.filter((result) => result.completedNoDelta).map((result) => result.targetRoleId),
    changedSections: uniqueStrings(input.mergeResults.flatMap((result) => result.changedSections)).sort(),
    savedCommitIds,
    headMovementAuditIds,
    retentionResult: input.retention,
    warningCount: warnings.length,
    warnings
  };
}

// Parses a JSON-like value into a string array.
function parseStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.length > 0) : [];
}

// Reads finite numbers from persisted summaries.
function readNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

// Checks whether a string is a supported five-domain profile section.
function isProfileSection(value: string): value is ProfileSection {
  return (
    value === "role_profile" ||
    value === "dialogue_style" ||
    value === "decision_action" ||
    value === "relationship_memory" ||
    value === "topic_memory"
  );
}

// Hashes PersonaDocument content excluding the volatile commit id.
function hashPersonaDocumentContent(document: PersonaDocument): string {
  return createHash("sha256")
    .update(
      stableStringify({
        workspaceId: document.workspaceId,
        targetRoleId: document.targetRoleId,
        roleProfile: document.roleProfile,
        dialogueStyleProfile: document.dialogueStyleProfile,
        decisionActionProfile: document.decisionActionProfile,
        relationshipMemories: document.relationshipMemories,
        topicMemories: document.topicMemories
      })
    )
    .digest("hex");
}

// Stringifies JSON values with sorted object keys for stable hashing.
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }

  if (typeof value === "object" && value !== null) {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}
