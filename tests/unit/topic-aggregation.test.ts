import { describe, expect, it } from "vitest";

import type { EvidenceRef, ObservationRecord } from "@persona-agent/contracts";
import { topicMemorySchema } from "@persona-agent/contracts";
import { aggregateCoreProfile, aggregateDecisionProfile, aggregateTopicMemories } from "@persona-agent/persona-core";

const generatedAt = "2026-06-27T00:00:00.000Z";

describe("Topic aggregation", () => {
  it("keeps topic observations scoped to TopicMemory without global promotion", () => {
    const ref = evidenceRef("evref_topic", "msg_1", "evdedupe_topic");
    const topicObservation = observationRecord({
      id: "obs_topic",
      domain: "topic",
      patternKey: { domain: "topic", key: "risk_boundary" },
      evidenceRefIds: [ref.id],
      scope: { topicId: "project_cleanup" }
    });
    const evidenceRefsById = new Map([[ref.id, ref]]);

    const topicMemories = aggregateTopicMemories({
      workspaceId: "ws_test",
      snapshotId: "snap_test",
      observationRecords: [topicObservation],
      evidenceRefsById,
      generatedAt
    });

    expect(topicMemories.map((memory) => topicMemorySchema.parse(memory))).toHaveLength(1);
    expect(topicMemories[0]).toMatchObject({
      personId: "person_test",
      topicId: "project_cleanup",
      normalizedTopic: "project_cleanup",
      originalTopicLabels: ["project_cleanup"],
      patterns: {
        risk_boundary: [
          expect.objectContaining({
            observationIds: ["obs_topic"],
            patternKey: { domain: "topic", key: "risk_boundary" }
          })
        ]
      }
    });

    expect(
      aggregateCoreProfile({
        workspaceId: "ws_test",
        personId: "person_test",
        snapshotId: "snap_test",
        observationRecords: [topicObservation],
        evidenceRefsById,
        generatedAt
      }).valueSystem
    ).toEqual({});

    expect(
      aggregateDecisionProfile({
        workspaceId: "ws_test",
        personId: "person_test",
        snapshotId: "snap_test",
        observationRecords: [topicObservation],
        evidenceRefsById,
        generatedAt
      }).patterns
    ).toEqual({});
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
    speakerPersonId: "person_test",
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
  domain: ObservationRecord["domain"];
  patternKey: ObservationRecord["patternKey"];
  evidenceRefIds: string[];
  scope: ObservationRecord["scope"];
}): ObservationRecord {
  return {
    id: input.id,
    workspaceId: "ws_test",
    personId: "person_test",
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
