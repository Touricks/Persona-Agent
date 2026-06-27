import { describe, expect, it } from "vitest";

import {
  evidenceWindowBuildResponseSchema,
  observationValidationResponseSchema,
  providerTraceCreateResponseSchema,
  windowExtractionParseResponseSchema
} from "@persona-agent/contracts";
import { createApp } from "../../apps/api/src/app.js";

const createdAtPattern = /^\d{4}-\d{2}-\d{2}T/;

describe("Evidence audit API contract", () => {
  it("builds windows, parses provider output, and validates candidate observations", async () => {
    const app = createApp();
    const timelineMessages = [
      timelineMessage("msg_1", 0, "说话人 1", "结论必须回到原文引用。"),
      timelineMessage("msg_2", 1, "说话人 1", "如果引用缺失，就先标记证据不足。"),
      timelineMessage("msg_3", 2, "说话人 1", "这条消息让窗口达到上限。"),
      timelineMessage("msg_4", 3, "说话人 2", "新的窗口会保留重叠消息。")
    ];
    const providerOutput = {
      status: "ok",
      valueObservations: {
        core_motivation: [
          {
            claim: "说话人要求结论必须回到原文引用。",
            evidence: [{ messageId: "msg_1", quote: "结论必须回到原文引用" }]
          }
        ]
      }
    };

    const windowResponse = await app.request("/api/workspaces/ws_test/evidence-windows/build", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sourceDocumentId: "src_test",
        timelineMessages,
        speakerBindings: [speakerBinding("说话人 1", "person_test"), speakerBinding("说话人 2")],
        policy: {
          version: "window_policy_v1",
          maxMessages: 3,
          overlapMessages: 1,
          maxTimeGapMinutes: 30
        }
      })
    });

    expect(windowResponse.status).toBe(200);
    const windowBody = evidenceWindowBuildResponseSchema.parse(await windowResponse.json());
    expect(windowBody.data.evidenceWindows).toHaveLength(2);
    expect(windowBody.data.evidenceWindows[0]?.createdAt).toMatch(createdAtPattern);

    const extractionResponse = await app.request("/api/workspaces/ws_test/window-extractions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        domain: "core",
        output: providerOutput
      })
    });

    expect(extractionResponse.status).toBe(200);
    expect(windowExtractionParseResponseSchema.parse(await extractionResponse.json()).data.parsedOutput).toMatchObject({
      status: "ok"
    });

    const traceResponse = await app.request("/api/workspaces/ws_test/provider-traces", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        providerTraceId: "trace_test",
        provider: "responses_api",
        model: "endpoint_test",
        requestId: "req_test",
        domain: "core",
        schemaVersion: "core_window_output_v1",
        evidenceWindowId: windowBody.data.evidenceWindows[0]?.id,
        requestBody: {
          headers: {
            Authorization: "Bearer secret-token"
          }
        },
        rawOutput: providerOutput,
        validationStatus: "schema_valid"
      })
    });

    expect(traceResponse.status).toBe(200);
    const traceBody = providerTraceCreateResponseSchema.parse(await traceResponse.json());
    expect(JSON.stringify(traceBody.data.providerTrace.requestBody)).not.toContain("secret-token");

    const observationResponse = await app.request("/api/workspaces/ws_test/observations/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sourceDocumentId: "src_test",
        personId: "person_test",
        evidenceWindow: windowBody.data.evidenceWindows[0],
        timelineMessages,
        candidate: {
          claim: "说话人要求结论必须回到原文引用。",
          evidence: [{ messageId: "msg_1", quote: "结论必须回到原文引用" }]
        },
        domain: "core",
        patternKey: { domain: "core", key: "core_motivation" }
      })
    });

    expect(observationResponse.status).toBe(200);
    const observationBody = observationValidationResponseSchema.parse(await observationResponse.json());
    expect(observationBody.data).toMatchObject({
      observationRecord: {
        personId: "person_test",
        validationStatus: "validated"
      },
      evidenceRefs: [expect.objectContaining({ canonicalMessageId: "msg_1" })]
    });
    expect(observationBody.data.rejected).toBeUndefined();
  });
});

function timelineMessage(id: string, orderIndex: number, sourceSpeakerLabel: string, text: string) {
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

function speakerBinding(sourceSpeakerLabel: string, personId?: string) {
  return {
    id: `bind_${sourceSpeakerLabel === "说话人 1" ? "one" : "two"}`,
    workspaceId: "ws_test",
    sourceDocumentId: "src_test",
    sourceSpeakerId: `speaker_${sourceSpeakerLabel === "说话人 1" ? "one" : "two"}`,
    sourceSpeakerLabel,
    action: personId ? "bind_existing" : "unknown",
    status: "confirmed",
    confirmedByUser: true,
    confirmedAt: "2026-06-27T00:00:00.000Z",
    ...(personId ? { personId } : {})
  };
}
