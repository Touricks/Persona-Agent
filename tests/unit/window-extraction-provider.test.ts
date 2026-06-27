import { describe, expect, it } from "vitest";

import {
  buildWindowExtractionRequest,
  createResponsesProviderClient,
  safeParseWindowExtractionOutput,
  parseWindowExtractionOutput
} from "@persona-agent/ai";
import type { AnalysisLens, CanonicalTimelineMessage, EvidenceWindow, PersonaDomain } from "@persona-agent/contracts";
import {
  compileProviderPromptInstructions,
  getWindowExtractionSurface,
  providerJsonSchemas,
  providerPromptTemplates
} from "@persona-agent/provider-surface";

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
      analysisLens: analysisLens(),
      targetPersonId: "person_test",
      schemaVersion: "core_window_output_v1",
      policyVersion: "provider_policy_v1",
      correlationId: "req_provider"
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

  it("includes lens, schema version, policy version, and correlation id in provider request text", () => {
    const surface = getWindowExtractionSurface("dialogue");
    const request = buildWindowExtractionRequest({
      domain: "dialogue",
      schemaName: "caller_schema_name_should_not_win",
      evidenceWindow: evidenceWindow(),
      timelineMessages: [timelineMessage()],
      analysisLens: analysisLens(),
      targetPersonId: "person_test",
      schemaVersion: "caller_schema_version_should_not_win",
      policyVersion: "provider_policy_v1",
      correlationId: "req_provider"
    });

    const body = JSON.parse(request.inputText);
    expect(request.schemaName).toBe(surface.schemaName);
    expect(body.schemaVersion).toBe(surface.schemaVersion);
    expect(body).toMatchObject({
      domain: "dialogue",
      targetPersonId: "person_test",
      policyVersion: "provider_policy_v1",
      correlationId: "req_provider",
      analysisLens: {
        id: "lens_test",
        purpose: "learn_self"
      },
      evidenceWindow: {
        id: "win_test",
        policyVersion: "window_policy_v1"
      }
    });
  });

  it("uses registry prompt and provider JSON schema for every extraction domain", () => {
    for (const domain of ["core", "dialogue", "decision", "relationship", "topic"] as const satisfies readonly PersonaDomain[]) {
      const surface = getWindowExtractionSurface(domain);
      const prompt = providerPromptTemplates[surface.promptTemplateId];
      const schema = providerJsonSchemas[surface.jsonSchemaId];
      const request = buildWindowExtractionRequest({
        domain,
        schemaName: "caller_schema_name_should_not_win",
        evidenceWindow: evidenceWindow(),
        timelineMessages: [timelineMessage()],
        analysisLens: analysisLens(),
        targetPersonId: "person_test",
        schemaVersion: "caller_schema_version_should_not_win",
        policyVersion: "provider_policy_v1",
        correlationId: "req_provider"
      });

      expect(request.instructions).toBe(compileProviderPromptInstructions(prompt));
      expect(request.instructions).toContain("Dynamic / Retrieved Content");
      expect(request.instructions).toContain("JSON schema");
      expect(request.instructions).not.toContain(prompt.maintainer.purpose);
      expect(request.schemaName).toBe(surface.schemaName);
      expect(request.jsonSchema).toEqual(schema.jsonSchema);
      expect(JSON.parse(request.inputText)).toMatchObject({
        domain,
        schemaVersion: surface.schemaVersion
      });
    }
  });

  it("returns stable parse rejection details for malformed JSON", () => {
    const result = safeParseWindowExtractionOutput({ domain: "core", outputText: "not json" });

    expect(result).toMatchObject({
      ok: false,
      parseStatus: "parse_rejected",
      rejectionReason: "malformed_json"
    });
  });
});

function analysisLens(): AnalysisLens {
  return {
    id: "lens_test",
    workspaceId: "ws_test",
    name: "Self lens",
    purpose: "learn_self",
    perspectivePersonId: "person_test",
    targetPersonIds: ["person_test"],
    contextPersonIds: [],
    excludedPersonIds: [],
    createdAt: "2026-06-27T00:00:00.000Z",
    updatedAt: "2026-06-27T00:00:00.000Z"
  };
}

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
