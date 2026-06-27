import { describe, expect, it } from "vitest";

import type { CandidateObservation, CanonicalTimelineMessage, EvidenceWindow } from "@persona-agent/contracts";
import { observationRecordSchema, personEvidenceIndexSchema } from "@persona-agent/contracts";
import { buildPersonEvidenceIndex, validateCandidateObservationEvidence } from "@persona-agent/persona-core";

const createdAt = "2026-06-27T00:00:00.000Z";

describe("Evidence records", () => {
  it("turns validated candidate observations into observation records and person evidence index entries", () => {
    const timeline = [
      timelineMessage("msg_1", 0, "说话人 1", "结论必须回到原文引用。"),
      timelineMessage("msg_2", 1, "说话人 1", "如果引用缺失，就先标记证据不足。")
    ];
    const window = evidenceWindow(["msg_1", "msg_2"]);
    const candidate: CandidateObservation = {
      claim: "说话人要求结论必须回到原文引用。",
      evidence: [{ messageId: "msg_1", quote: "结论必须回到原文引用" }],
      counterEvidence: [{ messageId: "msg_2", quote: "标记证据不足" }],
      scopeHints: { situationLabel: "Phase 5 implementation" }
    };

    const validated = validateCandidateObservationEvidence({
      workspaceId: "ws_test",
      sourceDocumentId: "src_test",
      personId: "person_test",
      evidenceWindow: window,
      timeline,
      candidate,
      domain: "core",
      patternKey: { domain: "core", key: "core_motivation" },
      createdAt
    });

    expect(validated.ok).toBe(true);
    if (!validated.ok) {
      throw new Error("expected candidate observation to validate");
    }

    expect(observationRecordSchema.parse(validated.observationRecord)).toMatchObject({
      workspaceId: "ws_test",
      personId: "person_test",
      sourceDocumentId: "src_test",
      evidenceWindowId: "win_test",
      domain: "core",
      patternKey: { domain: "core", key: "core_motivation" },
      claim: "说话人要求结论必须回到原文引用。",
      evidenceRefIds: [validated.evidenceRefs[0]?.id],
      counterEvidenceRefIds: [validated.counterEvidenceRefs[0]?.id],
      scope: { situationLabel: "Phase 5 implementation" },
      firstObservedAt: "2026-06-27T00:00:00.000Z",
      lastObservedAt: "2026-06-27T00:01:00.000Z",
      validationStatus: "validated"
    });

    const indexEntries = buildPersonEvidenceIndex({
      workspaceId: "ws_test",
      personId: "person_test",
      observationRecord: validated.observationRecord,
      evidenceWindow: window,
      evidenceRefs: validated.evidenceRefs,
      counterEvidenceRefs: validated.counterEvidenceRefs,
      bindingStatus: "confirmed",
      createdAt
    });

    expect(indexEntries.map((entry) => personEvidenceIndexSchema.parse(entry))).toHaveLength(2);
    expect(indexEntries).toMatchObject([
      {
        personId: "person_test",
        observationRecordId: validated.observationRecord.id,
        evidenceRole: "support",
        dedupeKey: validated.evidenceRefs[0]?.dedupeKey
      },
      {
        personId: "person_test",
        observationRecordId: validated.observationRecord.id,
        evidenceRole: "counter",
        dedupeKey: validated.counterEvidenceRefs[0]?.dedupeKey
      }
    ]);

    const rejected = validateCandidateObservationEvidence({
      workspaceId: "ws_test",
      sourceDocumentId: "src_test",
      personId: "person_test",
      evidenceWindow: window,
      timeline,
      candidate: {
        claim: "改写 quote 不得进入正式记录。",
        evidence: [{ messageId: "msg_1", quote: "不存在的 quote" }]
      },
      domain: "core",
      patternKey: { domain: "core", key: "core_motivation" },
      createdAt
    });

    expect(rejected).toMatchObject({
      ok: false,
      reason: "quote_mismatch"
    });
  });
});

function timelineMessage(
  id: string,
  orderIndex: number,
  sourceSpeakerLabel: string,
  text: string
): CanonicalTimelineMessage {
  return {
    id,
    sourceDocumentId: "src_test",
    sourceMessageId: `source_${orderIndex}`,
    orderIndex,
    timestamp: `2026-06-27T00:0${orderIndex}:00.000Z`,
    sourceSpeakerLabel,
    text,
    replyTo: [],
    sourceSpan: {
      startOffset: orderIndex * 100,
      endOffset: orderIndex * 100 + text.length
    },
    parserQuality: "exact",
    messageType: "human_message"
  };
}

function evidenceWindow(messageIds: string[]): EvidenceWindow {
  return {
    id: "win_test",
    workspaceId: "ws_test",
    sourceDocumentId: "src_test",
    policyVersion: "window_policy_v1",
    messageIds,
    participantPersonIds: ["person_test"],
    unresolvedSpeakerLabels: [],
    startTimestamp: "2026-06-27T00:00:00.000Z",
    endTimestamp: "2026-06-27T00:01:00.000Z",
    buildReason: "max_messages",
    createdAt
  };
}
