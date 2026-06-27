import { describe, expect, it } from "vitest";

import type { EvidenceRef, ObservationRecord } from "@persona-agent/contracts";
import { relationshipMemorySchema } from "@persona-agent/contracts";
import { aggregateCoreProfile, aggregateRelationshipMemories } from "@persona-agent/persona-core";

const generatedAt = "2026-06-27T00:00:00.000Z";

describe("Relationship aggregation", () => {
  it("preserves owner to counterpart direction and does not contaminate counterpart CoreProfile", () => {
    const ref = evidenceRef("evref_relation", "msg_1", "evdedupe_relation");
    const relationshipObservation = observationRecord({
      id: "obs_relation",
      personId: "person_a",
      domain: "relationship",
      patternKey: { domain: "relationship", key: "attitude" },
      evidenceRefIds: [ref.id],
      scope: { relationshipPersonId: "person_b" }
    });

    const memories = aggregateRelationshipMemories({
      workspaceId: "ws_test",
      snapshotId: "snap_test",
      observationRecords: [relationshipObservation],
      evidenceRefsById: new Map([[ref.id, ref]]),
      generatedAt
    });

    expect(memories.map((memory) => relationshipMemorySchema.parse(memory))).toHaveLength(1);
    expect(memories[0]).toMatchObject({
      ownerPersonId: "person_a",
      counterpartPersonId: "person_b",
      patterns: {
        attitude: [
          expect.objectContaining({
            observationIds: ["obs_relation"],
            patternKey: { domain: "relationship", key: "attitude" }
          })
        ]
      }
    });

    const counterpartCore = aggregateCoreProfile({
      workspaceId: "ws_test",
      personId: "person_b",
      snapshotId: "snap_test",
      observationRecords: [relationshipObservation],
      evidenceRefsById: new Map([[ref.id, ref]]),
      generatedAt
    });

    expect(counterpartCore.valueSystem).toEqual({});
  });
});

function evidenceRef(id: string, canonicalMessageId: string, dedupeKey: string): EvidenceRef {
  return {
    id,
    workspaceId: "ws_test",
    sourceDocumentId: "src_test",
    evidenceWindowId: "win_test",
    canonicalMessageId,
    sourceMessageId: canonicalMessageId.replace("msg", "source"),
    speakerPersonId: "person_a",
    timestamp: generatedAt,
    quote: "quote",
    sourceSpan: {
      startOffset: 0,
      endOffset: 5
    },
    quoteMatchStatus: "exact",
    dedupeKey,
    createdAt: generatedAt
  };
}

function observationRecord(input: {
  id: string;
  personId: string;
  domain: ObservationRecord["domain"];
  patternKey: ObservationRecord["patternKey"];
  evidenceRefIds: string[];
  scope: ObservationRecord["scope"];
}): ObservationRecord {
  return {
    id: input.id,
    workspaceId: "ws_test",
    personId: input.personId,
    sourceDocumentId: "src_test",
    evidenceWindowId: "win_test",
    domain: input.domain,
    patternKey: input.patternKey,
    claim: `${input.id} claim`,
    evidenceRefIds: input.evidenceRefIds,
    counterEvidenceRefIds: [],
    scope: input.scope,
    firstObservedAt: generatedAt,
    lastObservedAt: generatedAt,
    validationStatus: "validated",
    createdAt: generatedAt
  };
}
