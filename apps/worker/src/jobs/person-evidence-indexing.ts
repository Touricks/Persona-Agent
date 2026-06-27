import type {
  EvidenceBindingStatus,
  EvidenceRef,
  EvidenceWindow,
  ObservationRecord,
  PersonEvidenceIndex
} from "@persona-agent/contracts";
import { buildPersonEvidenceIndex } from "@persona-agent/persona-core";

export interface RunPersonEvidenceIndexingJobInput {
  workspaceId: string;
  personId: string;
  observationRecords: ObservationRecord[];
  evidenceWindowsById: Map<string, EvidenceWindow>;
  evidenceRefsById: Map<string, EvidenceRef>;
  bindingStatus: EvidenceBindingStatus;
  createdAt: string;
}

export function runPersonEvidenceIndexingJob(input: RunPersonEvidenceIndexingJobInput): PersonEvidenceIndex[] {
  return input.observationRecords.flatMap((observationRecord) => {
    const evidenceWindow = input.evidenceWindowsById.get(observationRecord.evidenceWindowId);
    if (!evidenceWindow) {
      throw new Error(`Evidence window ${observationRecord.evidenceWindowId} is required for evidence indexing.`);
    }

    return buildPersonEvidenceIndex({
      workspaceId: input.workspaceId,
      personId: input.personId,
      observationRecord,
      evidenceWindow,
      evidenceRefs: refsForIds(observationRecord.evidenceRefIds, input.evidenceRefsById),
      counterEvidenceRefs: refsForIds(observationRecord.counterEvidenceRefIds, input.evidenceRefsById),
      bindingStatus: input.bindingStatus,
      createdAt: input.createdAt
    });
  });
}

function refsForIds(ids: string[], evidenceRefsById: Map<string, EvidenceRef>): EvidenceRef[] {
  return ids.map((id) => {
    const evidenceRef = evidenceRefsById.get(id);
    if (!evidenceRef) {
      throw new Error(`EvidenceRef ${id} is required for evidence indexing.`);
    }
    return evidenceRef;
  });
}
