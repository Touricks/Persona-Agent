import {
  buildPersonalityMemoryExtractionRequest,
  parseStructuredProviderOutput,
  type LlmProvider
} from "@persona-agent/ai";
import type {
  AttitudeCardRepository,
  CorrectionGuidanceRepository,
  EvidenceGapRepository,
  MemoryRepository,
  PersonalityRepository,
  SourceDocumentRepository,
  SpeakerBindingRepository,
  WorkspaceRepository
} from "@persona-agent/db";
import { personalityMemoryExtractionOutputSchema, writeMemoryDocumentJobPayloadSchema } from "@persona-agent/contracts";
import {
  NoopMemoryIndexer,
  applyMemoryPatch,
  buildMemoryPatchInput,
  buildPersonalityMemoryExtractionInput,
  renderMemoryDocument
} from "@persona-agent/persona-core";
import { normalizeOrientationAssumptions } from "@persona-agent/persona-core";
import { validatePersonalityMemoryExtraction } from "@persona-agent/persona-core";

export async function runWriteMemoryDocumentJob(
  payload: unknown,
  dependencies: {
    corrections: CorrectionGuidanceRepository;
    memory: MemoryRepository;
    workspaces?: WorkspaceRepository;
    sourceDocuments?: SourceDocumentRepository;
    speakerBindings?: SpeakerBindingRepository;
    attitudeCards?: AttitudeCardRepository;
    evidenceGaps?: EvidenceGapRepository;
    personality?: PersonalityRepository;
    provider?: LlmProvider;
    indexer?: NoopMemoryIndexer;
  }
) {
  const parsed = writeMemoryDocumentJobPayloadSchema.parse(payload);
  if (hasPersonalityDependencies(dependencies)) {
    return runPersonalityMemoryDocumentJob(parsed.workspaceId, dependencies);
  }

  const corrections = await dependencies.corrections.listActive(parsed.workspaceId);
  const patch = buildMemoryPatchInput({
    workspaceId: parsed.workspaceId,
    corrections
  });
  const applied = applyMemoryPatch({ workspaceId: parsed.workspaceId, patch });
  const saved = await dependencies.memory.saveVersion(parsed.workspaceId, applied.entries, renderMemoryDocument(applied.entries));
  const indexer = dependencies.indexer ?? new NoopMemoryIndexer();
  await indexer.upsert(saved.entries);

  return {
    workspaceId: parsed.workspaceId,
    status: "memory_ready",
    memoryDocumentId: saved.document.id,
    memoryDocumentVersionId: saved.version.id,
    activeEntryIds: saved.entries.map((entry) => entry.id),
    revokedEntryIds: []
  };
}

async function runPersonalityMemoryDocumentJob(
  workspaceId: ReturnType<typeof writeMemoryDocumentJobPayloadSchema.parse>["workspaceId"],
  dependencies: {
    corrections: CorrectionGuidanceRepository;
    memory: MemoryRepository;
    workspaces: WorkspaceRepository;
    sourceDocuments: SourceDocumentRepository;
    speakerBindings: SpeakerBindingRepository;
    attitudeCards: AttitudeCardRepository;
    evidenceGaps?: EvidenceGapRepository;
    personality: PersonalityRepository;
    provider?: LlmProvider;
    indexer?: NoopMemoryIndexer;
  }
) {
  const workspace = await dependencies.workspaces.get(workspaceId);
  const timeline = await dependencies.sourceDocuments.getTimelineForWorkspace(workspaceId);
  const speakerBindings = await dependencies.speakerBindings.listForWorkspace(workspaceId);
  const evidenceSpans = await dependencies.attitudeCards.listEvidenceSpans(workspaceId);
  const attitudeCards = await dependencies.attitudeCards.listUsableCards(workspaceId);
  const corrections = await dependencies.corrections.listActive(workspaceId);
  const evidenceGaps = dependencies.evidenceGaps ? await dependencies.evidenceGaps.listForWorkspace(workspaceId) : [];
  const orientationSnapshot = normalizeOrientationAssumptions(workspace);
  const dimensionSet = workspace.personalityDimensionSet ?? "combined_mbti_ocean";

  const run = await dependencies.personality.createRun({
    workspaceId,
    dimensionSet,
    orientationSnapshot,
    providerTraceRef: null
  });

  if (!dependencies.provider) {
    const failed = await dependencies.personality.failRun(
      run.id,
      "Personality memory extraction requires a configured LLM provider."
    );
    return {
      workspaceId,
      status: "memory_failed",
      personalityExtractionRunId: failed.id,
      activeEntryIds: [],
      revokedEntryIds: []
    };
  }

  const extractionInput = buildPersonalityMemoryExtractionInput({
    workspaceId,
    dimensionSet,
    orientationSnapshot,
    timelineMessages: timeline.messages,
    speakerBindings,
    evidenceSpans,
    attitudeCards,
    corrections,
    evidenceGaps
  });

  let traceRequestId: string | null = null;
  try {
    const trace = await dependencies.provider.generateStructured(buildPersonalityMemoryExtractionRequest(extractionInput));
    traceRequestId = trace.requestId;
    const parsedOutput = parseStructuredProviderOutput(trace, personalityMemoryExtractionOutputSchema);
    if (!parsedOutput.ok) {
      throw parsedOutput.error;
    }
    validatePersonalityMemoryExtraction({
      dimensionSet,
      memoryPatch: parsedOutput.value.memoryPatch,
      signals: parsedOutput.value.signals,
      evidenceSpans,
      attitudeCards
    });

    const applied = applyMemoryPatch({ workspaceId, patch: parsedOutput.value.memoryPatch });
    const saved = await dependencies.memory.saveVersion(
      workspaceId,
      applied.entries,
      renderMemoryDocument(applied.entries, { personalitySignals: parsedOutput.value.signals })
    );
    const completedExtraction = await dependencies.personality.completeRun(run.id, parsedOutput.value.signals, trace.requestId);
    const indexer = dependencies.indexer ?? new NoopMemoryIndexer();
    await indexer.upsert(saved.entries);

    return {
      workspaceId,
      status: "memory_ready",
      memoryDocumentId: saved.document.id,
      memoryDocumentVersionId: saved.version.id,
      personalityExtractionRunId: completedExtraction.run.id,
      activeEntryIds: saved.entries.map((entry) => entry.id),
      revokedEntryIds: []
    };
  } catch (error) {
    const failed = await dependencies.personality.failRun(
      run.id,
      error instanceof Error ? error.message : "Personality memory extraction failed.",
      traceRequestId
    );
    return {
      workspaceId,
      status: "memory_failed",
      personalityExtractionRunId: failed.id,
      activeEntryIds: [],
      revokedEntryIds: []
    };
  }
}

function hasPersonalityDependencies(dependencies: {
  workspaces?: WorkspaceRepository;
  sourceDocuments?: SourceDocumentRepository;
  speakerBindings?: SpeakerBindingRepository;
  attitudeCards?: AttitudeCardRepository;
  personality?: PersonalityRepository;
}): dependencies is {
  corrections: CorrectionGuidanceRepository;
  memory: MemoryRepository;
  workspaces: WorkspaceRepository;
  sourceDocuments: SourceDocumentRepository;
  speakerBindings: SpeakerBindingRepository;
  attitudeCards: AttitudeCardRepository;
  personality: PersonalityRepository;
} {
  return Boolean(
    dependencies.workspaces &&
      dependencies.sourceDocuments &&
      dependencies.speakerBindings &&
      dependencies.attitudeCards &&
      dependencies.personality
  );
}
