import type {
  CandidateObservation,
  CanonicalTimelineMessage,
  EvidenceRef,
  EvidenceWindow,
  ObservationRecord,
  PersonEvidenceIndex,
  PersonaDomain,
  PersonaPatternKey
} from "@persona-agent/contracts";
import {
  coreWindowOutputSchema,
  canonicalTimelineMessageSchema,
  decisionWindowOutputSchema,
  dialogueWindowOutputSchema,
  evidenceWindowSchema,
  observationValidationJobPayloadSchema,
  relationshipWindowOutputSchema,
  topicWindowOutputSchema,
  type ObservationValidationJobPayload
} from "@persona-agent/contracts";
import type {
  CanonicalTimelineMessageRow,
  EvidenceRepository,
  EvidenceWindowRow,
  ImportRepository,
  NewEvidenceRefRow,
  NewObservationRecordRow,
  NewPersonEvidenceIndexRow,
  ProviderTraceRow
} from "@persona-agent/db";
import { buildPersonEvidenceIndex, validateCandidateObservationEvidence } from "@persona-agent/persona-core";
import { QueueRuntimeError } from "../runtime/retry-classification.js";

export interface RunObservationValidationJobInput {
  workspaceId: string;
  sourceDocumentId: string;
  personId: string;
  evidenceWindow: EvidenceWindow;
  timeline: CanonicalTimelineMessage[];
  candidate: CandidateObservation;
  domain: PersonaDomain;
  patternKey: PersonaPatternKey;
  createdAt: string;
}

export function runObservationValidationJob(input: RunObservationValidationJobInput) {
  return validateCandidateObservationEvidence(input);
}

export interface ObservationValidationDependencies {
  evidenceRepository: EvidenceRepository;
  importRepository: Pick<ImportRepository, "listTimelineMessages">;
  now(): string;
}

export interface ObservationValidationRuntimeResult {
  observationRecordIds: string[];
  evidenceRefIds: string[];
  rejectedCount: number;
}

export function createObservationValidationRepositoryDependencies(input: {
  evidenceRepository: EvidenceRepository;
  importRepository: Pick<ImportRepository, "listTimelineMessages">;
  now?: () => string;
}): ObservationValidationDependencies {
  return {
    evidenceRepository: input.evidenceRepository,
    importRepository: input.importRepository,
    now: input.now ?? (() => new Date().toISOString())
  };
}

export function createObservationValidationHandler(dependencies: ObservationValidationDependencies) {
  return async (payload: unknown): Promise<void> => {
    const parsed = observationValidationJobPayloadSchema.parse(payload);
    await runObservationValidationFromProviderTraceJob(parsed, dependencies);
  };
}

export async function runObservationValidationFromProviderTraceJob(
  payload: ObservationValidationJobPayload,
  dependencies: ObservationValidationDependencies
): Promise<ObservationValidationRuntimeResult> {
  const providerTrace = await dependencies.evidenceRepository.getProviderTrace(
    payload.workspaceId,
    payload.providerTraceId
  );
  if (!providerTrace) {
    throw validationError(`ProviderTrace ${payload.providerTraceId} was not found.`);
  }
  if (providerTrace.evidenceWindowId !== payload.windowId || providerTrace.domain !== payload.domain) {
    throw validationError("Observation validation payload does not match persisted ProviderTrace metadata.");
  }
  if (providerTrace.traceStatus !== "parsed" || providerTrace.parseStatus !== "schema_valid") {
    return { observationRecordIds: [], evidenceRefIds: [], rejectedCount: 0 };
  }

  const evidenceWindow = await loadEvidenceWindow(payload, dependencies);
  const timeline = await loadWindowTimeline(evidenceWindow, dependencies);
  const candidates = extractProviderTraceCandidates(providerTrace);
  const observationRecordIds: string[] = [];
  const evidenceRefIds: string[] = [];
  let rejectedCount = 0;

  for (const candidate of candidates) {
    const result = validateCandidateObservationEvidence({
      workspaceId: payload.workspaceId,
      sourceDocumentId: evidenceWindow.sourceDocumentId ?? providerTrace.evidenceWindowId,
      personId: payload.personId,
      evidenceWindow,
      timeline,
      candidate: candidate.candidate,
      domain: payload.domain,
      patternKey: candidate.patternKey,
      createdAt: dependencies.now()
    });

    if (!result.ok) {
      rejectedCount += 1;
      continue;
    }

    const savedRefs = await dependencies.evidenceRepository.saveEvidenceRefs(
      [...result.evidenceRefs, ...result.counterEvidenceRefs].map(evidenceRefToRow)
    );
    const savedRecord = await dependencies.evidenceRepository.saveObservationRecord(
      observationRecordToRow(result.observationRecord)
    );
    const indexEntries = buildPersonEvidenceIndex({
      workspaceId: payload.workspaceId,
      personId: payload.personId,
      observationRecord: result.observationRecord,
      evidenceWindow,
      evidenceRefs: result.evidenceRefs,
      counterEvidenceRefs: result.counterEvidenceRefs,
      bindingStatus: "confirmed",
      createdAt: dependencies.now()
    });
    await dependencies.evidenceRepository.savePersonEvidenceIndex(indexEntries.map(personEvidenceIndexToRow));
    observationRecordIds.push(savedRecord.id);
    evidenceRefIds.push(...savedRefs.map((ref) => ref.id));
  }

  return { observationRecordIds, evidenceRefIds, rejectedCount };
}

interface ExtractedCandidate {
  candidate: CandidateObservation;
  patternKey: PersonaPatternKey;
}

function extractProviderTraceCandidates(providerTrace: ProviderTraceRow): ExtractedCandidate[] {
  switch (providerTrace.domain) {
    case "core": {
      const output = coreWindowOutputSchema.parse(providerTrace.rawOutput);
      return candidateEntries("core", output.valueObservations);
    }
    case "dialogue": {
      const output = dialogueWindowOutputSchema.parse(providerTrace.rawOutput);
      return candidateEntries("dialogue", output.dialoguePatterns);
    }
    case "decision": {
      const output = decisionWindowOutputSchema.parse(providerTrace.rawOutput);
      return candidateEntries("decision", output.decisionPatterns);
    }
    case "relationship": {
      const output = relationshipWindowOutputSchema.parse(providerTrace.rawOutput);
      return candidateEntries("relationship", output.relationshipPatterns);
    }
    case "topic": {
      const output = topicWindowOutputSchema.parse(providerTrace.rawOutput);
      return candidateEntries("topic", output.topicPatterns);
    }
    default:
      throw validationError(`Unsupported provider trace domain ${providerTrace.domain}.`);
  }
}

function candidateEntries(
  domain: PersonaDomain,
  groups: Record<string, CandidateObservation[] | undefined> | undefined
): ExtractedCandidate[] {
  if (!groups) {
    return [];
  }
  return Object.entries(groups).flatMap(([key, candidates]) =>
    (candidates ?? []).map((candidate) => ({
      candidate,
      patternKey: { domain, key } as PersonaPatternKey
    }))
  );
}

async function loadEvidenceWindow(
  payload: ObservationValidationJobPayload,
  dependencies: ObservationValidationDependencies
): Promise<EvidenceWindow> {
  const rows = await dependencies.evidenceRepository.getEvidenceWindowsByIds(payload.workspaceId, [payload.windowId]);
  const row = rows[0];
  if (!row) {
    throw validationError(`EvidenceWindow ${payload.windowId} was not found.`);
  }
  return evidenceWindowRowToContract(row);
}

async function loadWindowTimeline(
  evidenceWindow: EvidenceWindow,
  dependencies: ObservationValidationDependencies
): Promise<CanonicalTimelineMessage[]> {
  if (!evidenceWindow.sourceDocumentId) {
    throw validationError(`EvidenceWindow ${evidenceWindow.id} does not include sourceDocumentId.`);
  }
  const rows = await dependencies.importRepository.listTimelineMessages(
    evidenceWindow.workspaceId,
    evidenceWindow.sourceDocumentId
  );
  const messageIds = new Set<string>(evidenceWindow.messageIds);
  return rows.filter((row) => messageIds.has(row.id)).map(timelineRowToContract);
}

function evidenceWindowRowToContract(row: EvidenceWindowRow): EvidenceWindow {
  return evidenceWindowSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    sourceDocumentId: row.sourceDocumentId,
    messageIds: row.messageIds as string[],
    policyVersion: row.policyVersion,
    participantPersonIds: row.participantPersonIds as string[],
    unresolvedSpeakerLabels: row.unresolvedSpeakerLabels as string[],
    startTimestamp: toIso(row.startTimestamp),
    endTimestamp: toIso(row.endTimestamp),
    buildReason: row.buildReason as EvidenceWindow["buildReason"],
    overlapGroupId: row.overlapGroupId ?? undefined,
    createdAt: toIso(row.createdAt)
  });
}

function timelineRowToContract(row: CanonicalTimelineMessageRow): CanonicalTimelineMessage {
  return canonicalTimelineMessageSchema.parse({
    id: row.id,
    sourceDocumentId: row.sourceDocumentId,
    sourceMessageId: row.sourceMessageId,
    orderIndex: row.orderIndex,
    timestamp: toIso(row.timestamp),
    sourceSpeakerLabel: row.sourceSpeakerLabel,
    text: row.text,
    replyTo: row.replyTo,
    sourceSpan: row.sourceSpan,
    parserQuality: row.parserQuality ?? undefined,
    threadId: row.threadId ?? undefined,
    messageType: row.messageType as CanonicalTimelineMessage["messageType"]
  });
}

function evidenceRefToRow(ref: EvidenceRef): NewEvidenceRefRow {
  return {
    id: ref.id,
    workspaceId: ref.workspaceId,
    sourceDocumentId: ref.sourceDocumentId,
    evidenceWindowId: ref.evidenceWindowId,
    canonicalMessageId: ref.canonicalMessageId,
    sourceMessageId: ref.sourceMessageId,
    speakerPersonId: ref.speakerPersonId,
    timestamp: new Date(ref.timestamp),
    quote: ref.quote,
    sourceSpan: ref.sourceSpan,
    quoteMatchStatus: ref.quoteMatchStatus,
    dedupeKey: ref.dedupeKey,
    createdAt: new Date(ref.createdAt)
  };
}

function observationRecordToRow(record: ObservationRecord): NewObservationRecordRow {
  return {
    ...record,
    firstObservedAt: new Date(record.firstObservedAt),
    lastObservedAt: new Date(record.lastObservedAt),
    createdAt: new Date(record.createdAt)
  };
}

function personEvidenceIndexToRow(index: PersonEvidenceIndex): NewPersonEvidenceIndexRow {
  return {
    ...index,
    createdAt: new Date(index.createdAt)
  };
}

function validationError(message: string): QueueRuntimeError {
  return new QueueRuntimeError({
    code: "schema_validation_failed",
    message,
    recoverability: "revise_input"
  });
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}
