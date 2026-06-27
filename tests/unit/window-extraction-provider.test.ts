import { describe, expect, it } from "vitest";

import {
  buildWindowExtractionRequest,
  createResponsesProviderClient,
  parseWindowExtractionOutput
} from "@persona-agent/ai";
import type { CanonicalTimelineMessage, EvidenceWindow } from "@persona-agent/contracts";

describe("Window extraction provider", () => {
  it("builds Responses API JSON schema requests and parses output text from response content", async () => {
    const captured: { url?: string; init?: RequestInit } = {};
    const fetchImpl: typeof fetch = async (url, init) => {
      captured.url = String(url);
      captured.init = init;
      return new Response(
        JSON.stringify({
          id: "resp_test",
          object: "response",
          status: "completed",
          model: "endpoint_test",
          output_text: null,
          output: [
            {
              type: "message",
              role: "assistant",
              content: [
                {
                  type: "output_text",
                  text: "{\"status\":\"ok\",\"valueObservations\":{\"core_motivation\":[{\"claim\":\"说话人要求证据闭环。\",\"evidence\":[{\"messageId\":\"msg_1\",\"quote\":\"证据闭环\"}]}]}}"
                }
              ]
            }
          ],
          usage: {
            input_tokens: 10,
            output_tokens: 20,
            total_tokens: 30
          }
        }),
        {
          status: 200,
          headers: { "content-type": "application/json", "x-request-id": "req_test" }
        }
      );
    };
    const client = createResponsesProviderClient({
      baseUrl: "https://provider.example/api/v3",
      endpointId: "endpoint_test",
      apiKey: "key_test",
      fetchImpl
    });

    const request = buildWindowExtractionRequest({
      domain: "core",
      schemaName: "core_window_output_v1",
      evidenceWindow: evidenceWindow(),
      timelineMessages: [timelineMessage()],
      targetPersonId: "person_test"
    });
    const response = await client.createJsonResponse(request);
    const body = JSON.parse(String(captured.init?.body));

    expect(captured.url).toBe("https://provider.example/api/v3/responses");
    expect(captured.init?.headers).toMatchObject({
      Authorization: "Bearer key_test",
      "Content-Type": "application/json"
    });
    expect(body).toMatchObject({
      model: "endpoint_test",
      store: true,
      stream: false,
      text: {
        format: {
          type: "json_schema",
          name: "core_window_output_v1",
          strict: true
        }
      }
    });
    expect(response).toMatchObject({
      responseId: "resp_test",
      requestId: "req_test",
      outputText: expect.stringContaining("\"status\":\"ok\""),
      tokenCost: 30
    });
    expect(parseWindowExtractionOutput({ domain: "core", outputText: response.outputText })).toMatchObject({
      status: "ok"
    });
  });
});

function evidenceWindow(): EvidenceWindow {
  return {
    id: "win_test",
    workspaceId: "ws_test",
    sourceDocumentId: "src_test",
    policyVersion: "window_policy_v1",
    messageIds: ["msg_1"],
    participantPersonIds: ["person_test"],
    unresolvedSpeakerLabels: [],
    startTimestamp: "2026-06-27T00:00:00.000Z",
    endTimestamp: "2026-06-27T00:00:00.000Z",
    buildReason: "max_messages",
    createdAt: "2026-06-27T00:00:00.000Z"
  };
}

function timelineMessage(): CanonicalTimelineMessage {
  return {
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
  };
}
