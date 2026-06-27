import { describe, expect, it } from "vitest";

import type { EvidenceRef, ObservationRecord } from "@persona-agent/contracts";
import { coreProfileSchema } from "@persona-agent/contracts";
import { aggregateCoreProfile } from "@persona-agent/persona-core";

const createdAt = "2026-06-27T00:00:00.000Z";

describe("CoreProfile aggregation", () => {
  it("requires independent evidence before activating a CoreValuePattern", () => {
    const firstRef = evidenceRef("evref_a", "msg_1", "evdedupe_a", "2026-06-27T00:00:00.000Z");
    const secondRef = evidenceRef("evref_b", "msg_2", "evdedupe_b", "2026-06-27T00:05:00.000Z");
    const counterRef = evidenceRef("evref_c", "msg_3", "evdedupe_c", "2026-06-27T00:07:00.000Z");

    const single = aggregateCoreProfile({
      workspaceId: "ws_test",
      personId: "person_test",
      snapshotId: "snap_test",
      observationRecords: [observationRecord("obs_a", [firstRef.id], [])],
      evidenceRefsById: new Map([[firstRef.id, firstRef]]),
      generatedAt: createdAt
    });

    expect(coreProfileSchema.parse(single).valueSystem.core_motivation?.[0]).toMatchObject({
      lifecycle: "needs_more_evidence",
      supportingObservationIds: ["obs_a"],
      evidenceSummary: {
        distinctEvidenceCount: 1
      }
    });

    const active = aggregateCoreProfile({
      workspaceId: "ws_test",
      personId: "person_test",
      snapshotId: "snap_test",
      observationRecords: [
        observationRecord("obs_a", [firstRef.id], []),
        observationRecord("obs_b", [secondRef.id], [])
      ],
      evidenceRefsById: new Map([
        [firstRef.id, firstRef],
        [secondRef.id, secondRef]
      ]),
      generatedAt: createdAt
    });

    expect(active.valueSystem.core_motivation?.[0]).toMatchObject({
      lifecycle: "active",
      supportingObservationIds: ["obs_a", "obs_b"],
      evidenceSummary: {
        distinctEvidenceCount: 2,
        supportMessageCount: 2
      }
    });

    const mixed = aggregateCoreProfile({
      workspaceId: "ws_test",
      personId: "person_test",
      snapshotId: "snap_test",
      observationRecords: [
        observationRecord("obs_a", [firstRef.id], []),
        observationRecord("obs_b", [secondRef.id], [counterRef.id])
      ],
      evidenceRefsById: new Map([
        [firstRef.id, firstRef],
        [secondRef.id, secondRef],
        [counterRef.id, counterRef]
      ]),
      generatedAt: createdAt
    });

    expect(mixed.valueSystem.core_motivation?.[0]).toMatchObject({
      lifecycle: "mixed",
      counterObservationIds: ["obs_b"],
      limits: expect.arrayContaining(["Counter evidence is present; keep this pattern bounded."])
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

function observationRecord(id: string, evidenceRefIds: string[], counterEvidenceRefIds: string[]): ObservationRecord {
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
    firstObservedAt: "2026-06-27T00:00:00.000Z",
    lastObservedAt: "2026-06-27T00:00:00.000Z",
    validationStatus: "validated",
    createdAt
  };
}
