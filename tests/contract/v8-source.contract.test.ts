import { describe, expect, it } from "vitest";

import {
  canonicalInputMessageSchema,
  canonicalTimelineMessageSchema,
  isoDateTimeStringSchema,
  sourceDocumentSchema
} from "@persona-agent/contracts";

describe("v8 source contracts", () => {
  it("accepts source documents and canonical input messages with ISO timestamps", () => {
    expect(isoDateTimeStringSchema.safeParse(new Date()).success).toBe(false);

    expect(
      sourceDocumentSchema.parse({
        id: "src_contract",
        workspaceId: "ws_contract",
        filename: "feishu.txt",
        importFormat: "feishu_txt",
        rawTextHash: "hash_contract",
        createdAt: "2026-06-27T00:00:00.000Z",
        parseStatus: "pending",
        mergeStatus: "staged"
      })
    ).toMatchObject({
      importFormat: "feishu_txt"
    });

    expect(
      canonicalInputMessageSchema.parse({
        message_id: "source_message_1",
        timestamp: "2026-06-27T00:00:00.000Z",
        speaker: "说话人 1",
        text: "先确认需求再实现。",
        reply_to: ["source_message_0"]
      })
    ).toMatchObject({
      reply_to: ["source_message_0"]
    });
  });

  it("keeps canonical timeline source spans valid and speaker-neutral", () => {
    expect(() =>
      canonicalTimelineMessageSchema.parse({
        id: "msg_contract",
        sourceDocumentId: "src_contract",
        sourceMessageId: "source_message_1",
        orderIndex: 0,
        timestamp: "2026-06-27T00:00:00.000Z",
        sourceSpeakerLabel: "说话人 1",
        text: "先确认需求再实现。",
        replyTo: [],
        sourceSpan: {
          startOffset: 20,
          endOffset: 10
        },
        messageType: "human_message"
      })
    ).toThrow();
  });
});
