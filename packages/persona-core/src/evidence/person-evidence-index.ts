import { createHash } from "node:crypto";

import {
  personEvidenceIndexSchema,
  type EvidenceBindingStatus,
  type EvidenceRef,
  type EvidenceWindow,
  type ObservationRecord,
  type PersonEvidenceIndex
} from "@persona-agent/contracts";

export interface BuildPersonEvidenceIndexInput {
  workspaceId: string;
  personId: string;
  observationRecord: ObservationRecord;
  evidenceWindow: EvidenceWindow;
  evidenceRefs: EvidenceRef[];
  counterEvidenceRefs: EvidenceRef[];
  bindingStatus: EvidenceBindingStatus;
  createdAt: string;
}

export function buildPersonEvidenceIndex(input: BuildPersonEvidenceIndexInput): PersonEvidenceIndex[] {
  return [
    ...input.evidenceRefs.map((evidenceRef) => createIndexEntry(input, evidenceRef, "support")),
    ...input.counterEvidenceRefs.map((evidenceRef) => createIndexEntry(input, evidenceRef, "counter"))
  ];
}

function createIndexEntry(
  input: BuildPersonEvidenceIndexInput,
  evidenceRef: EvidenceRef,
  evidenceRole: "support" | "counter"
): PersonEvidenceIndex {
  return personEvidenceIndexSchema.parse({
    id: `idx_${stableHash(input.observationRecord.id, evidenceRef.id, evidenceRole)}`,
    workspaceId: input.workspaceId,
    personId: input.personId,
    evidenceRefId: evidenceRef.id,
    observationRecordId: input.observationRecord.id,
    evidenceWindowId: input.evidenceWindow.id,
    domain: input.observationRecord.domain,
    patternKey: input.observationRecord.patternKey,
    scope: input.observationRecord.scope,
    evidenceRole,
    dedupeKey: evidenceRef.dedupeKey,
    bindingStatus: input.bindingStatus,
    createdAt: input.createdAt
  });
}

function stableHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}
