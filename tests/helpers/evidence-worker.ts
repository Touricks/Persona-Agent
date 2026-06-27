import type { CanonicalTimelineMessage, SpeakerPersonBinding } from "@persona-agent/contracts";

export function createCanonicalTimeline(): CanonicalTimelineMessage[] {
  return [
    {
      id: "msg_1",
      sourceDocumentId: "src_test",
      sourceMessageId: "source_1",
      orderIndex: 0,
      timestamp: "2026-06-27T00:00:00.000Z",
      sourceSpeakerLabel: "说话人 1",
      text: "证据闭环",
      replyTo: [],
      sourceSpan: {
        startOffset: 0,
        endOffset: 4
      },
      parserQuality: "exact",
      messageType: "human_message"
    }
  ];
}

export function speakerBinding(sourceSpeakerLabel: string, personId: string): SpeakerPersonBinding {
  return {
    id: "bind_test",
    workspaceId: "ws_test",
    sourceDocumentId: "src_test",
    sourceSpeakerId: "speaker_test",
    sourceSpeakerLabel,
    personId,
    action: "bind_existing",
    status: "confirmed",
    confirmedByUser: true,
    confirmedAt: "2026-06-27T00:00:00.000Z"
  };
}
