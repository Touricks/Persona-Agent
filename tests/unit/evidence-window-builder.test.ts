import { describe, expect, it } from "vitest";

import type { CanonicalTimelineMessage, SpeakerPersonBinding } from "@persona-agent/contracts";
import { evidenceWindowSchema } from "@persona-agent/contracts";
import { buildEvidenceWindows } from "@persona-agent/persona-core";

const createdAt = "2026-06-27T00:00:00.000Z";

describe("Evidence window builder", () => {
  it("builds deterministic overlapping windows and preserves unresolved speaker labels", () => {
    const timeline = [
      timelineMessage("msg_1", 0, "说话人 1", "我先把证据列出来。"),
      timelineMessage("msg_2", 1, "说话人 2", "我需要看到原文引用。"),
      timelineMessage("msg_3", 2, "说话人 1", "这条可以作为窗口重叠消息。"),
      timelineMessage("msg_4", 3, "说话人 3", "我只是旁观补充一句。"),
      timelineMessage("msg_5", 4, "说话人 1", "结论必须回到 quote。")
    ];
    const speakerBindings = [
      speakerBinding("说话人 1", "person_1", "bind_1"),
      speakerBinding("说话人 2", undefined, "bind_2", "unknown")
    ];

    const input = {
      workspaceId: "ws_test",
      sourceDocumentId: "src_test",
      timeline,
      speakerBindings,
      createdAt,
      policy: {
        version: "window_policy_v1",
        maxMessages: 3,
        overlapMessages: 1,
        maxTimeGapMinutes: 30
      }
    };

    const first = buildEvidenceWindows(input);
    const second = buildEvidenceWindows(input);

    expect(second).toEqual(first);
    expect(first.map((window) => evidenceWindowSchema.parse(window))).toHaveLength(2);
    expect(first.map((window) => window.messageIds)).toEqual([
      ["msg_1", "msg_2", "msg_3"],
      ["msg_3", "msg_4", "msg_5"]
    ]);
    expect(first[0]).toMatchObject({
      workspaceId: "ws_test",
      sourceDocumentId: "src_test",
      policyVersion: "window_policy_v1",
      participantPersonIds: ["person_1"],
      unresolvedSpeakerLabels: [],
      buildReason: "max_messages"
    });
    expect(first[1]).toMatchObject({
      participantPersonIds: ["person_1"],
      unresolvedSpeakerLabels: ["说话人 3"],
      buildReason: "overlap",
      overlapGroupId: first[0]?.overlapGroupId
    });
    expect(first[0]?.overlapGroupId).toMatch(/^win_group_/);
  });
});

function timelineMessage(
  id: string,
  orderIndex: number,
  sourceSpeakerLabel: string,
  text: string
): CanonicalTimelineMessage {
  const minute = String(orderIndex).padStart(2, "0");
  return {
    id,
    sourceDocumentId: "src_test",
    sourceMessageId: `source_${orderIndex}`,
    orderIndex,
    timestamp: `2026-06-27T00:${minute}:00.000Z`,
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

function speakerBinding(
  sourceSpeakerLabel: string,
  personId: string | undefined,
  id: string,
  action: SpeakerPersonBinding["action"] = "bind_existing"
): SpeakerPersonBinding {
  return {
    id,
    workspaceId: "ws_test",
    sourceDocumentId: "src_test",
    sourceSpeakerId: `speaker_${id}`,
    sourceSpeakerLabel,
    action,
    status: "confirmed",
    confirmedByUser: true,
    confirmedAt: createdAt,
    ...(personId ? { personId } : {})
  };
}
