import { describe, expect, it } from "vitest";

import type { CanonicalTimelineMessage, EvidenceWindow } from "@persona-agent/contracts";
import { evidenceRefSchema } from "@persona-agent/contracts";
import { validateQuoteEvidence } from "@persona-agent/persona-core";

const createdAt = "2026-06-27T00:00:00.000Z";

describe("Evidence quote validation", () => {
  it("creates EvidenceRef only when the quote matches a message inside the window", () => {
    const timeline = [
      timelineMessage("msg_1", 0, "证据必须来自原文 quote。", 100),
      timelineMessage("msg_2", 1, "窗口外消息不能被引用。", 200)
    ];
    const window = evidenceWindow(["msg_1"]);

    const accepted = validateQuoteEvidence({
      workspaceId: "ws_test",
      sourceDocumentId: "src_test",
      evidenceWindow: window,
      timeline,
      pointer: { messageId: "msg_1", quote: "原文 quote" },
      createdAt
    });
    const repeated = validateQuoteEvidence({
      workspaceId: "ws_test",
      sourceDocumentId: "src_test",
      evidenceWindow: window,
      timeline,
      pointer: { messageId: "msg_1", quote: "原文 quote" },
      createdAt
    });

    expect(accepted.ok).toBe(true);
    expect(repeated).toEqual(accepted);
    if (!accepted.ok) {
      throw new Error("expected valid quote evidence");
    }
    expect(evidenceRefSchema.parse(accepted.evidenceRef)).toMatchObject({
      workspaceId: "ws_test",
      sourceDocumentId: "src_test",
      evidenceWindowId: "win_test",
      canonicalMessageId: "msg_1",
      sourceMessageId: "source_0",
      quote: "原文 quote",
      sourceSpan: {
        startOffset: 106,
        endOffset: 114
      },
      quoteMatchStatus: "exact",
      createdAt
    });
    expect(accepted.evidenceRef.dedupeKey).toMatch(/^evdedupe_/);

    expect(
      validateQuoteEvidence({
        workspaceId: "ws_test",
        sourceDocumentId: "src_test",
        evidenceWindow: window,
        timeline,
        pointer: { messageId: "msg_missing", quote: "不存在" },
        createdAt
      })
    ).toMatchObject({ ok: false, reason: "missing_message" });

    expect(
      validateQuoteEvidence({
        workspaceId: "ws_test",
        sourceDocumentId: "src_test",
        evidenceWindow: window,
        timeline,
        pointer: { messageId: "msg_2", quote: "窗口外消息" },
        createdAt
      })
    ).toMatchObject({ ok: false, reason: "outside_window" });

    expect(
      validateQuoteEvidence({
        workspaceId: "ws_test",
        sourceDocumentId: "src_test",
        evidenceWindow: window,
        timeline,
        pointer: { messageId: "msg_1", quote: "改写 quote" },
        createdAt
      })
    ).toMatchObject({ ok: false, reason: "quote_mismatch" });
  });
});

function timelineMessage(
  id: string,
  orderIndex: number,
  text: string,
  startOffset: number
): CanonicalTimelineMessage {
  return {
    id,
    sourceDocumentId: "src_test",
    sourceMessageId: `source_${orderIndex}`,
    orderIndex,
    timestamp: `2026-06-27T00:0${orderIndex}:00.000Z`,
    sourceSpeakerLabel: "说话人 1",
    text,
    replyTo: [],
    sourceSpan: {
      startOffset,
      endOffset: startOffset + text.length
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
