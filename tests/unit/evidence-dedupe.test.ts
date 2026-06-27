import { describe, expect, it } from "vitest";

import type { EvidenceRef, ObservationRecord } from "@persona-agent/contracts";
import { evidenceSupportSummarySchema } from "@persona-agent/contracts";
import { calculateEvidenceSupportSummary } from "@persona-agent/persona-core";

describe("Evidence dedupe and support summary", () => {
  it("counts overlapped evidence spans once while preserving counter evidence", () => {
    const supportA = evidenceRef("evref_a", "msg_1", "evdedupe_same", "2026-06-27T00:00:00.000Z");
    const supportB = evidenceRef("evref_b", "msg_1", "evdedupe_same", "2026-06-27T00:00:00.000Z");
    const counter = evidenceRef("evref_c", "msg_2", "evdedupe_counter", "2026-06-27T00:02:00.000Z");
    const summary = calculateEvidenceSupportSummary({
      observationRecords: [
        observationRecord("obs_a", [supportA.id], [], "2026-06-27T00:00:00.000Z"),
        observationRecord("obs_b", [supportB.id], [counter.id], "2026-06-27T00:02:00.000Z")
      ],
      evidenceRefsById: new Map([
        [supportA.id, supportA],
        [supportB.id, supportB],
        [counter.id, counter]
      ])
    });

    expect(evidenceSupportSummarySchema.parse(summary)).toEqual({
      distinctEvidenceCount: 1,
      sourceDocumentCount: 1,
      supportMessageCount: 1,
      counterEvidenceCount: 1,
      firstObservedAt: "2026-06-27T00:00:00.000Z",
      lastObservedAt: "2026-06-27T00:02:00.000Z"
    });
  });
});

function evidenceRef(id: string, canonicalMessageId: string, dedupeKey: string, timestamp: string): EvidenceRef {
  return {
    id,
    workspaceId: "ws_test",
    sourceDocumentId: "src_test",
    evidenceWindowId: "win_test",
    canonicalMessageId,
    sourceMessageId: canonicalMessageId.replace("msg", "source"),
    speakerPersonId: "person_test",
    timestamp,
    quote: "quote",
    sourceSpan: {
      startOffset: 0,
      endOffset: 5
    },
    quoteMatchStatus: "exact",
    dedupeKey,
    createdAt: timestamp
  };
}

function observationRecord(
  id: string,
  evidenceRefIds: string[],
  counterEvidenceRefIds: string[],
  observedAt: string
): ObservationRecord {
  return {
    id,
    workspaceId: "ws_test",
    personId: "person_test",
    sourceDocumentId: "src_test",
    evidenceWindowId: "win_test",
    domain: "core",
    patternKey: { domain: "core", key: "core_motivation" },
    claim: "说话人要求证据闭环。",
    evidenceRefIds,
    counterEvidenceRefIds,
    firstObservedAt: observedAt,
    lastObservedAt: observedAt,
    validationStatus: "validated",
    createdAt: observedAt
  };
}
