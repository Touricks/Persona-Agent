// Deterministic Profile Build merge, version-save, retention, and final trace orchestration.
import { createHash } from "node:crypto";
import {
  personaDocumentSchema,
  type PersonaDocument,
  type ProfileCandidateObservationView,
  type ProfileFact,
  type ProfilePattern,
  type ProfileSection,
  type RetentionCleanupResult,
  type SavePersonaVersionResult
} from "@persona-memory/contracts";
import {
  ProfileBuildRepository,
  ProfileBuildRepositoryError,
  type FinalizeProfileBuildTraceResult,
  type ProfileMergeTargetInput
} from "@persona-memory/db";
import { WorkerFinalInvariantError } from "./errors";

const mergePolicyVersion = "deterministic-profile-merge.phase4.v1";
const personaDocumentVersion = "persona-document.v10";

export interface RunProfileMergeAndVersionInput {
  repository: ProfileBuildRepository;
  workspaceId: string;
  profileBuildRunId: string;
}

export interface ProfileMergeTargetResult {
  acceptedObservationCount: number;
  changedSections: ProfileSection[];
  completedNoDelta: boolean;
  documentCandidateHash?: string;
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

    if (existingSaveStep?.status === "succeeded" || existingSaveStep?.status === "skipped") {
      mergeResults.push(buildMergeResultFromSaveStep(run.targetRoleIds[0] ?? "target_unknown", existingSaveStep.outputSummary));
    } else {
      for (const targetRoleId of run.targetRoleIds) {
        const targetInput = await input.repository.getProfileMergeInput({
          workspaceId: input.workspaceId,
          profileBuildRunId: input.profileBuildRunId,
          targetRoleId
        });
        const mergeResult = mergeVerifiedObservations(targetInput);
        await input.repository.markProfileBuildMergeSucceeded({
          workspaceId: input.workspaceId,
          profileBuildRunId: input.profileBuildRunId,
          targetRoleId,
          verifiedObservationCount: targetInput.acceptedObservations.length,
          changedSections: mergeResult.changedSections,
          documentCandidateHash: mergeResult.documentCandidateHash,
          mergeSummary: buildTargetMergeSummary(targetInput, mergeResult),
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
            warnings: mergeResult.warnings
          });
          continue;
        }

        const saveResult = await input.repository.savePersonaVersion({
          workspaceId: input.workspaceId,
          profileBuildRunId: input.profileBuildRunId,
          targetRoleId,
          documentVersion: personaDocumentVersion,
          personaDocument: mergeResult.document,
          sourceManifest: {
            profileBuildRunId: input.profileBuildRunId,
            sourceDocumentIds: run.sourceDocumentIds,
            acceptedObservationIds: targetInput.acceptedObservations.map((observation) => observation.observationRecordId),
            mergePolicyVersion
          },
          profileChangeSummary: {
            profileBuildRunId: input.profileBuildRunId,
            targetRoleId,
            changedSections: mergeResult.changedSections,
            acceptedObservationCount: targetInput.acceptedObservations.length,
            rejectedObservationCount: targetInput.rejectedObservationCount,
            mergePolicyVersion,
            warnings: mergeResult.warnings
          }
        });
        saveResults.push(saveResult);
        mergeResults.push({
          targetRoleId,
          acceptedObservationCount: targetInput.acceptedObservations.length,
          rejectedObservationCount: targetInput.rejectedObservationCount,
          changedSections: mergeResult.changedSections,
          completedNoDelta: saveResult.status === "completed_no_delta",
          documentCandidateHash: saveResult.documentHash ?? mergeResult.documentCandidateHash,
          ...(saveResult.commit === undefined ? {} : { savedCommitId: saveResult.commit.id }),
          warnings: mergeResult.warnings
        });
      }

      if (saveResults.length === 0) {
        const noDeltaTarget = mergeResults[0];
        await input.repository.completeProfileBuildNoDelta({
          workspaceId: input.workspaceId,
          profileBuildRunId: input.profileBuildRunId,
          targetRoleId: noDeltaTarget?.targetRoleId ?? run.targetRoleIds[0] ?? "target_unknown",
          reason: "no_valid_delta",
          resultSummary: {
            profileBuildRunId: input.profileBuildRunId,
            status: "completed_no_delta",
            mergePolicyVersion,
            completedNoDeltaTargets: mergeResults.map((result) => result.targetRoleId)
          }
        });
      }
    }

    const retention = await getOrRunRetentionCleanup(input.repository, input.workspaceId, input.profileBuildRunId);
    const finalTrace = await input.repository.finalizeProfileBuildTrace({
      workspaceId: input.workspaceId,
      profileBuildRunId: input.profileBuildRunId,
      summary: buildFinalTraceSummary({
        profileBuildRunId: input.profileBuildRunId,
        mergeResults,
        saveResults,
        retention
      })
    });

    return { finalTrace, mergeResults, saveResults, retention };
  } catch (error) {
    if (error instanceof ProfileBuildRepositoryError) {
      throw new WorkerFinalInvariantError(error.message);
    }

    throw error;
  }
}

// Builds a PersonaDocument candidate from accepted backend-owned observation records only.
function mergeVerifiedObservations(input: ProfileMergeTargetInput): DeterministicMergeResult {
  const baseDocument = cloneOrCreateDocument(input);
  const warnings: string[] = [];
  const changedSections = new Set<ProfileSection>();

  for (const observation of input.acceptedObservations) {
    const changed = applyObservation(baseDocument, observation, warnings);
    if (changed) {
      changedSections.add(observation.section);
    }
  }

  refreshDocumentSummaries(baseDocument);
  const documentCandidateHash = hashPersonaDocumentContent(baseDocument);
  const previousHash = input.previousDocument === undefined ? undefined : hashPersonaDocumentContent(input.previousDocument);
  const personaCommitId = `persona_commit_${hashId(`${input.run.id}:${input.targetRoleId}:${documentCandidateHash}`)}`;
  const document = personaDocumentSchema.parse({ ...baseDocument, personaCommitId });

  return {
    document,
    documentCandidateHash,
    changedSections: [...changedSections].sort(),
    hasDelta: input.acceptedObservations.length > 0 && documentCandidateHash !== previousHash && changedSections.size > 0,
    warnings
  };
}

// Applies one verified observation to the matching five-domain document section.
function applyObservation(document: PersonaDocument, observation: ProfileCandidateObservationView, warnings: string[]): boolean {
  if (observation.targetRoleId !== document.targetRoleId || observation.verification.validationStatus !== "accepted") {
    return false;
  }

  if (observation.section === "role_profile") {
    appendUniqueById(document.roleProfile.identityFacts, buildProfileFact(observation));
    return true;
  }

  if (observation.section === "dialogue_style") {
    appendUniqueById(document.dialogueStyleProfile.tonePatterns, buildProfilePattern(observation));
    return true;
  }

  if (observation.section === "decision_action") {
    appendUniqueById(document.decisionActionProfile.goalPatterns, buildProfilePattern(observation));
    return true;
  }

  if (observation.section === "relationship_memory") {
    return applyRelationshipObservation(document, observation, warnings);
  }

  return applyTopicObservation(document, observation);
}

// Applies a relationship-memory observation only when a non-target counterpart evidence role exists.
function applyRelationshipObservation(document: PersonaDocument, observation: ProfileCandidateObservationView, warnings: string[]): boolean {
  const counterpartRoleId = observation.verification.evidenceRefs.find(
    (evidence) => evidence.evidenceRole === "counter" && evidence.speakerRoleId !== undefined && evidence.speakerRoleId !== document.targetRoleId
  )?.speakerRoleId;
  if (counterpartRoleId === undefined) {
    warnings.push(`relationship observation ${observation.observationRecordId} skipped without context counterpart evidence`);
    return false;
  }

  const existing = document.relationshipMemories.find((memory) => memory.counterpartRoleId === counterpartRoleId);
  const pattern = buildProfilePattern(observation);
  if (existing === undefined) {
    document.relationshipMemories.push({
      counterpartRoleId,
      summary: "1 verified relationship pattern.",
      knownFactsAboutCounterpart: [],
      interactionPatterns: [pattern],
      relationshipBoundaries: []
    });
    return true;
  }

  appendUniqueById(existing.interactionPatterns, pattern);
  existing.summary = `${existing.interactionPatterns.length} verified relationship pattern(s).`;
  return true;
}

// Applies a topic-memory observation into a deterministic topic bucket.
function applyTopicObservation(document: PersonaDocument, observation: ProfileCandidateObservationView): boolean {
  const topicKey = extractTopicKey(observation);
  const existing = document.topicMemories.find((memory) => memory.topicKey === topicKey);
  const pattern = buildProfilePattern(observation);
  if (existing === undefined) {
    document.topicMemories.push({
      topicKey,
      normalizedTopic: topicKey,
      summary: "1 verified topic pattern.",
      stanceOrPreference: [pattern],
      ongoingThreads: []
    });
    return true;
  }

  appendUniqueById(existing.stanceOrPreference, pattern);
  existing.summary = `${existing.stanceOrPreference.length} verified topic pattern(s).`;
  return true;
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
      summary: "No verified decision and action observations yet.",
      goalPatterns: [],
      tradeoffPatterns: [],
      riskAndEvidencePatterns: []
    },
    relationshipMemories: [],
    topicMemories: []
  };
}

// Refreshes deterministic section summaries after merge.
function refreshDocumentSummaries(document: PersonaDocument): void {
  const roleCount =
    document.roleProfile.identityFacts.length +
    document.roleProfile.valuesAndMotivations.length +
    document.roleProfile.preferencesAndBoundaries.length;
  const dialogueCount =
    document.dialogueStyleProfile.tonePatterns.length +
    document.dialogueStyleProfile.expressionPatterns.length +
    document.dialogueStyleProfile.repairAndBoundaryPatterns.length;
  const decisionCount =
    document.decisionActionProfile.goalPatterns.length +
    document.decisionActionProfile.tradeoffPatterns.length +
    document.decisionActionProfile.riskAndEvidencePatterns.length;

  document.roleProfile.summary = roleCount === 0 ? "No verified role profile observations yet." : `${roleCount} verified role profile observation(s).`;
  document.dialogueStyleProfile.summary =
    dialogueCount === 0 ? "No verified dialogue style observations yet." : `${dialogueCount} verified dialogue style observation(s).`;
  document.decisionActionProfile.summary =
    decisionCount === 0 ? "No verified decision and action observations yet." : `${decisionCount} verified decision and action observation(s).`;
  document.relationshipMemories = document.relationshipMemories.sort((left, right) => left.counterpartRoleId.localeCompare(right.counterpartRoleId));
  document.topicMemories = document.topicMemories.sort((left, right) => left.topicKey.localeCompare(right.topicKey));
}

// Builds a stable fact row from one verified observation.
function buildProfileFact(observation: ProfileCandidateObservationView): ProfileFact {
  return {
    factId: `profile_fact_${hashId(observation.observationRecordId)}`,
    statement: observation.claim,
    sourceSummary: summarizeEvidence(observation)
  };
}

// Builds a stable pattern row from one verified observation.
function buildProfilePattern(observation: ProfileCandidateObservationView): ProfilePattern {
  return {
    patternId: `profile_pattern_${hashId(observation.observationRecordId)}`,
    summary: observation.claim,
    examples: uniqueStrings(observation.verification.evidenceRefs.map((evidence) => evidence.quote)).slice(0, 3)
  };
}

// Summarizes verified evidence without treating raw provider text as product truth.
function summarizeEvidence(observation: ProfileCandidateObservationView): string {
  const quotes = uniqueStrings(observation.verification.evidenceRefs.map((evidence) => evidence.quote)).slice(0, 3);
  return quotes.length === 0 ? "Verified by backend policy." : `Verified by ${quotes.length} evidence quote(s): ${quotes.join(" | ")}`;
}

// Extracts a stable topic key from backend-owned observation scope.
function extractTopicKey(observation: ProfileCandidateObservationView): string {
  const scopeHint = parseRecord(observation.scope.scopeHint);
  const topicLabel = typeof scopeHint.topicLabel === "string" ? scopeHint.topicLabel.trim() : "";
  return topicLabel.length === 0 ? `topic_${hashId(observation.claim).slice(0, 12)}` : normalizeTopicKey(topicLabel);
}

// Builds a trace-safe target merge summary.
function buildTargetMergeSummary(input: ProfileMergeTargetInput, mergeResult: DeterministicMergeResult): Record<string, unknown> {
  return {
    targetRoleId: input.targetRoleId,
    acceptedObservationCount: input.acceptedObservations.length,
    rejectedObservationCount: input.rejectedObservationCount,
    changedSections: mergeResult.changedSections,
    documentCandidateHash: mergeResult.documentCandidateHash,
    completedNoDelta: !mergeResult.hasDelta,
    mergePolicyVersion,
    warnings: mergeResult.warnings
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
    warnings: []
  };
}

// Runs retention cleanup once, preserving an already persisted retention result on duplicate delivery.
async function getOrRunRetentionCleanup(
  repository: ProfileBuildRepository,
  workspaceId: string,
  profileBuildRunId: string
): Promise<RetentionCleanupResult> {
  const existingRetentionStep = await repository.getProfileBuildStep({
    workspaceId,
    profileBuildRunId,
    stepName: "retention_cleanup"
  });
  if (existingRetentionStep?.status === "succeeded") {
    return {
      workspaceId,
      profileBuildRunId,
      discardedSourceDocumentIds: parseStringArray(existingRetentionStep.outputSummary.discardedSourceDocumentIds),
      redactedCanonicalMessageCount: readNumber(existingRetentionStep.outputSummary.redactedCanonicalMessageCount)
    };
  }

  return repository.cleanupSourceRetentionAfterMerge({ workspaceId, profileBuildRunId });
}

// Builds the final write_trace output summary for Trace Console explainability.
function buildFinalTraceSummary(input: {
  mergeResults: ProfileMergeTargetResult[];
  profileBuildRunId: string;
  retention: RetentionCleanupResult;
  saveResults: SavePersonaVersionResult[];
}): Record<string, unknown> {
  const savedCommitIds = input.saveResults.flatMap((result) => (result.commit === undefined ? [] : [result.commit.id]));
  const headMovementAuditIds = input.saveResults.flatMap((result) =>
    result.headMovementAuditId === undefined ? [] : [result.headMovementAuditId]
  );
  const warnings = input.mergeResults.flatMap((result) => result.warnings);

  return {
    profileBuildRunId: input.profileBuildRunId,
    mergePolicyVersion,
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

// Appends one item to a typed array when its stable id is not already present.
function appendUniqueById<T extends { factId?: string; patternId?: string }>(items: T[], item: T): void {
  const itemId = item.factId ?? item.patternId;
  if (itemId === undefined || items.some((existing) => (existing.factId ?? existing.patternId) === itemId)) {
    return;
  }

  items.push(item);
}

// Returns a normalized lowercase topic key.
function normalizeTopicKey(value: string): string {
  return value.trim().replace(/\s+/g, "_").toLowerCase();
}

// Returns unique non-empty strings while preserving source order.
function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}

// Parses a record-like value for nested scope metadata.
function parseRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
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

// Builds a compact deterministic id suffix.
function hashId(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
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
