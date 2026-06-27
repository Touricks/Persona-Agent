import {
  evidenceSupportSummarySchema,
  type EvidenceRef,
  type EvidenceSupportSummary,
  type ObservationRecord
} from "@persona-agent/contracts";

export interface CalculateEvidenceSupportSummaryInput {
  observationRecords: ObservationRecord[];
  evidenceRefsById: Map<string, EvidenceRef>;
}

export function calculateEvidenceSupportSummary(
  input: CalculateEvidenceSupportSummaryInput
): EvidenceSupportSummary {
  const supportRefs = refsForIds(
    input.observationRecords.flatMap((record) => record.evidenceRefIds),
    input.evidenceRefsById
  );
  const counterRefs = refsForIds(
    input.observationRecords.flatMap((record) => record.counterEvidenceRefIds),
    input.evidenceRefsById
  );
  const allRefs = [...supportRefs, ...counterRefs];

  if (supportRefs.length === 0 || allRefs.length === 0) {
    throw new Error("EvidenceSupportSummary requires at least one support EvidenceRef.");
  }

  const observedAt = allRefs.map((ref) => ref.timestamp).sort();

  return evidenceSupportSummarySchema.parse({
    distinctEvidenceCount: new Set(supportRefs.map((ref) => ref.dedupeKey)).size,
    sourceDocumentCount: new Set(supportRefs.map((ref) => ref.sourceDocumentId)).size,
    supportMessageCount: new Set(supportRefs.map((ref) => ref.canonicalMessageId)).size,
    counterEvidenceCount: new Set(counterRefs.map((ref) => ref.dedupeKey)).size,
    firstObservedAt: observedAt[0],
    lastObservedAt: observedAt[observedAt.length - 1]
  });
}

function refsForIds(ids: string[], evidenceRefsById: Map<string, EvidenceRef>): EvidenceRef[] {
  return ids.map((id) => {
    const evidenceRef = evidenceRefsById.get(id);
    if (!evidenceRef) {
      throw new Error(`EvidenceRef ${id} is missing from summary input.`);
    }
    return evidenceRef;
  });
}
