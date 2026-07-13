import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { WorkspaceModelCallMetadata, WorkspaceModelCallRecord } from "@persona-memory/contracts";

import { WorkspaceModelCallDetailView } from "./WorkspaceModelCallDetailView";
import { WorkspaceModelCallTimelineView } from "./WorkspaceModelCallTimelineView";

test("timeline renders canonical body-free rows with prompt identity and stable detail navigation", () => {
  const metadata = metadataFixture();
  const html = renderToStaticMarkup(
    <WorkspaceModelCallTimelineView
      initialState={{
        status: "ready",
        data: {
          modelCalls: [metadata],
          nextCursor: "cursor_2",
          availability: { state: "current", detail: { retention: { reason: null, unavailableCount: 0 } } }
        }
      }}
      workspaceId="workspace_trace"
    />
  );

  expect(html).toContain("Workspace model-call timeline");
  expect(html).toContain("/workspaces/workspace_trace/trace/model-calls/wmc_1");
  expect(html).toContain("doubao-pro");
  expect(html).toContain("persona.reply.generate.v1");
  expect(html).toContain("test-prompt-v1");
  expect(html).toContain("baseline");
  expect(html).toContain("28 tokens");
  expect(html).toContain("Load earlier calls");
  expect(html.indexOf("7/12/26")).toBeLessThan(html.indexOf("doubao-pro"));
  expect(html).not.toContain("EFFECTIVE_INPUT");
  expect(html).not.toContain("MODEL_OUTPUT");
  expect(html).not.toContain("Observatory event timeline");
  expect(html).not.toContain("trace/profile-build/");
  expect(html).not.toContain("trace/chat/");
});

test("timeline distinguishes loading, empty, retention gap, capacity warning, and typed denial", () => {
  const loading = renderToStaticMarkup(<WorkspaceModelCallTimelineView initialState={{ status: "loading" }} workspaceId="workspace_trace" />);
  const empty = renderToStaticMarkup(
    <WorkspaceModelCallTimelineView
      initialState={{ status: "ready", data: { modelCalls: [], availability: { state: "current", detail: { retention: { reason: null, unavailableCount: 0 } } } } }}
      workspaceId="workspace_trace"
    />
  );
  const retained = renderToStaticMarkup(
    <WorkspaceModelCallTimelineView
      initialState={{
        status: "ready",
        data: {
          modelCalls: [],
          availability: {
            state: "warning",
            code: "trace_snapshot_capacity_warning",
            detail: {
              candidateBytes: 50_000_000,
              warningBytes: 50_331_648,
              limitBytes: 67_108_864,
              retainedCount: 0,
              retention: {
                reason: "retention_expired",
                unavailableCount: 7,
                range: { oldestStartedAt: "2026-06-01T00:00:00.000Z", newestStartedAt: "2026-06-30T00:00:00.000Z" }
              }
            }
          }
        }
      }}
      workspaceId="workspace_trace"
    />
  );
  const denied = renderToStaticMarkup(
    <WorkspaceModelCallTimelineView initialState={{ status: "unavailable", code: "WORKSPACE_ACCESS_FORBIDDEN", statusCode: 403 }} workspaceId="workspace_trace" />
  );

  expect(loading).toContain("Loading model calls");
  expect(empty).toContain("No model calls recorded");
  expect(retained).toContain("Trace snapshot nearing capacity");
  expect(retained).toContain("7 older calls are unavailable");
  expect(denied).toContain("No model content was returned");
  expect(denied).not.toContain("Try reading again");
});

test("detail renders sensitive notice, prompt identity, structured panes, and accessible collapsible sections", () => {
  const metadata = metadataFixture();
  const html = renderToStaticMarkup(
    <WorkspaceModelCallDetailView
      initialState={{ status: "ready", data: { modelCall: metadata, record: recordFixture(metadata), availability: { state: "current" } } }}
      modelCallId="wmc_1"
      workspaceId="workspace_trace"
    />
  );

  expect(html).toContain("Sensitive model data");
  expect(html).toContain("prompt.test.v1");
  expect(html).toContain("persona-chat.contract.v1");
  expect(html).toContain("persona-chat.supply.v1");
  expect(html).toContain("persona-chat.response.v1");
  expect(html).toContain("EFFECTIVE_INPUT");
  expect(html).toContain("MODEL_OUTPUT");
  expect(html).toContain("Instructions / system prompt");
  expect(html).toContain("Messages / structured input");
  expect(html).toContain("Tools / runtime parameters");
  expect(html).toContain("Model-emitted tool calls");
  expect(html).toContain("Provider result");
  expect(html).toContain("aria-expanded=\"true\"");
  expect(html).toContain("trace-model-call-input-pane");
  expect(html).toContain("trace-model-call-output-pane");
  expect(html).not.toContain("API key");
  expect(html).not.toContain("Replay");
});

test("tool-call-only success treats emitted calls as output", () => {
  const metadata = metadataFixture();
  const record = recordFixture(metadata, {
    output: { modelToolCalls: [{ id: "tool_1", name: "search_memory", arguments: { query: "relationship" } }] }
  });
  const html = renderToStaticMarkup(
    <WorkspaceModelCallDetailView
      initialState={{ status: "ready", data: { modelCall: metadata, record, availability: { state: "current" } } }}
      modelCallId="wmc_1"
      workspaceId="workspace_trace"
    />
  );
  expect(html).toContain("emitted tool calls are the model output");
  expect(html).toContain("search_memory");
});

test("surfaces Responses function_call output as first-class model-emitted tool calls", () => {
  const metadata = metadataFixture({ providerSurfaceId: "persona.reply_signals.emit.v1" });
  const record = recordFixture(metadata, {
    output: {
      response: {
        id: "resp_retrieval_1",
        status: "completed",
        output: [{
          type: "function_call",
          id: "fc_retrieval_1",
          call_id: "call_retrieval_1",
          name: "emit_persona_reply_signals",
          arguments: JSON.stringify({ status: "sufficient", shouldContinue: false }),
          status: "completed"
        }]
      }
    }
  });
  const html = renderToStaticMarkup(
    <WorkspaceModelCallDetailView
      initialState={{ status: "ready", data: { modelCall: metadata, record, availability: { state: "current" } } }}
      modelCallId={metadata.modelCallId}
      workspaceId={metadata.workspaceId}
    />
  );
  const toolCallSection = html.slice(
    html.indexOf("Model-emitted tool calls"),
    html.indexOf("Provider result")
  );

  expect(toolCallSection).toContain("emit_persona_reply_signals");
  expect(toolCallSection).toContain("shouldContinue");
  expect(toolCallSection).toContain("call_retrieval_1");
  expect(toolCallSection).toContain("completed");
  expect(toolCallSection).not.toContain("None reported");
});

test("keeps malformed Responses function_call arguments readable without crashing", () => {
  const metadata = metadataFixture({ providerSurfaceId: "persona.reply_signals.emit.v1" });
  const record = recordFixture(metadata, {
    output: {
      response: {
        output: [{
          type: "function_call",
          call_id: "call_malformed_1",
          name: "emit_persona_reply_signals",
          arguments: '{"status":"sufficient"',
          status: "completed"
        }]
      }
    }
  });
  const html = renderToStaticMarkup(
    <WorkspaceModelCallDetailView
      initialState={{ status: "ready", data: { modelCall: metadata, record, availability: { state: "current" } } }}
      modelCallId={metadata.modelCallId}
      workspaceId={metadata.workspaceId}
    />
  );
  const toolCallSection = html.slice(
    html.indexOf("Model-emitted tool calls"),
    html.indexOf("Provider result")
  );

  expect(toolCallSection).toContain("emit_persona_reply_signals");
  expect(toolCallSection).toContain("sufficient");
  expect(toolCallSection).toContain("call_malformed_1");
  expect(toolCallSection).not.toContain("None reported");
});

test("projects Responses output_text once while keeping the raw envelope in collapsed diagnostics", () => {
  const metadata = metadataFixture();
  const record = recordFixture(metadata, {
    output: {
      response: {
        id: "response_with_repeated_envelope",
        instructions: "DUPLICATED_INSTRUCTIONS_MUST_NOT_BE_PRIMARY_OUTPUT",
        output_text: "PRIMARY_OUTPUT_TEXT",
        structured: { disposition: "complete" },
        output: [{ type: "message", content: [{ type: "output_text", text: "PRIMARY_OUTPUT_TEXT" }] }]
      }
    }
  });
  const html = renderToStaticMarkup(
    <WorkspaceModelCallDetailView
      initialState={{ status: "ready", data: { modelCall: metadata, record, availability: { state: "current" } } }}
      modelCallId={metadata.modelCallId}
      workspaceId={metadata.workspaceId}
    />
  );
  const responseSection = html.slice(
    html.indexOf("Model reply"),
    html.indexOf("Model-emitted tool calls")
  );
  const toolCallSection = html.slice(
    html.indexOf("Model-emitted tool calls"),
    html.indexOf("Provider response diagnostics")
  );
  const diagnosticsLabelIndex = html.indexOf("Provider response diagnostics");
  const diagnosticsSection = html.slice(html.lastIndexOf("<button", diagnosticsLabelIndex), html.indexOf("Provider result"));

  expect(responseSection).toContain("PRIMARY_OUTPUT_TEXT");
  expect(responseSection).not.toContain("DUPLICATED_INSTRUCTIONS_MUST_NOT_BE_PRIMARY_OUTPUT");
  expect(responseSection).not.toContain("response_with_repeated_envelope");
  expect(responseSection).not.toContain("disposition");
  expect(toolCallSection).toContain("None reported");
  expect(toolCallSection).not.toContain("PRIMARY_OUTPUT_TEXT");
  expect(diagnosticsSection).toContain("DUPLICATED_INSTRUCTIONS_MUST_NOT_BE_PRIMARY_OUTPUT");
  expect(diagnosticsSection).toContain("disposition");
  expect(diagnosticsSection).toContain('aria-expanded="false"');
});

test("projects nested Responses message text alongside first-class function calls", () => {
  const metadata = metadataFixture();
  const record = recordFixture(metadata, {
    output: {
      response: {
        output: [
          {
            type: "message",
            content: [
              { type: "output_text", text: "NESTED_OUTPUT_" },
              { type: "text", text: "TEXT" }
            ]
          },
          {
            type: "function_call",
            call_id: "call_with_text_1",
            name: "search_memory",
            arguments: JSON.stringify({ query: "shared memory" }),
            status: "completed"
          }
        ]
      }
    }
  });
  const html = renderToStaticMarkup(
    <WorkspaceModelCallDetailView
      initialState={{ status: "ready", data: { modelCall: metadata, record, availability: { state: "current" } } }}
      modelCallId={metadata.modelCallId}
      workspaceId={metadata.workspaceId}
    />
  );
  const responseSection = html.slice(html.indexOf("Model reply"), html.indexOf("Model-emitted tool calls"));
  const toolCallSection = html.slice(html.indexOf("Model-emitted tool calls"), html.indexOf("Provider response diagnostics"));

  expect(responseSection).toContain("NESTED_OUTPUT_TEXT");
  expect(responseSection).not.toContain("call_with_text_1");
  expect(toolCallSection).toContain("search_memory");
  expect(toolCallSection).toContain("shared memory");
  expect(toolCallSection).toContain("call_with_text_1");
});

test("unknown provider response stays readable as collapsed diagnostics without fabricating a reply", () => {
  const metadata = metadataFixture();
  const record = recordFixture(metadata, {
    output: { response: { unexpected_envelope: { value: 1 } } }
  });
  const html = renderToStaticMarkup(
    <WorkspaceModelCallDetailView
      initialState={{ status: "ready", data: { modelCall: metadata, record, availability: { state: "current" } } }}
      modelCallId={metadata.modelCallId}
      workspaceId={metadata.workspaceId}
    />
  );
  const responseSection = html.slice(html.indexOf("Model reply"), html.indexOf("Model-emitted tool calls"));
  const diagnosticsLabelIndex = html.indexOf("Provider response diagnostics");
  const diagnosticsSection = html.slice(html.lastIndexOf("<button", diagnosticsLabelIndex), html.indexOf("Provider result"));

  expect(responseSection).toContain("No readable model text was reported");
  expect(responseSection).not.toContain("unexpected_envelope");
  expect(diagnosticsSection).toContain("unexpected_envelope");
  expect(diagnosticsSection).toContain('aria-expanded="false"');
});

test("failed detail never renders a captured output as a model response", () => {
  const metadata = metadataFixture({ status: "failed", error: { code: "PROVIDER_TIMEOUT", message: "Timed out" } });
  const record = recordFixture(metadata, {
    status: "failed",
    output: { response: { text: "SHOULD_NOT_RENDER" }, modelToolCalls: [{ name: "SHOULD_NOT_RENDER" }] },
    error: { code: "PROVIDER_TIMEOUT", message: "Timed out" }
  });
  const html = renderToStaticMarkup(
    <WorkspaceModelCallDetailView
      initialState={{ status: "ready", data: { modelCall: metadata, record, availability: { state: "current" } } }}
      modelCallId="wmc_1"
      workspaceId="workspace_trace"
    />
  );
  expect(html).toContain("Model call failed");
  expect(html).toContain("PROVIDER_TIMEOUT");
  expect(html).not.toContain("SHOULD_NOT_RENDER");
});

test("capture-size and canonical unavailable detail never renders effective bodies", () => {
  const metadata = metadataFixture({
    captureState: "capture_size_limit_exceeded",
    captureFailure: { code: "capture_size_limit_exceeded", measuredBytes: 2000, limitBytes: 1000, noCompleteRecordRetained: true }
  });
  const unavailable = renderToStaticMarkup(
    <WorkspaceModelCallDetailView
      initialState={{
        status: "ready",
        data: {
          modelCall: metadata,
          availability: { state: "unavailable", code: "capture_size_limit_exceeded", detail: { measuredBytes: 2000, limitBytes: 1000 } }
        }
      }}
      modelCallId="wmc_1"
      workspaceId="workspace_trace"
    />
  );
  const missing = renderToStaticMarkup(
    <WorkspaceModelCallDetailView
      initialState={{
        status: "unavailable",
        code: "WORKSPACE_MODEL_CALL_NOT_FOUND",
        statusCode: 404,
        traceAvailability: {
          state: "current",
          detail: { retention: { reason: "retention_expired", unavailableCount: 3 } }
        }
      }}
      modelCallId="unknown"
      workspaceId="workspace_trace"
    />
  );

  expect(unavailable).toContain("Measured 2000 bytes; limit 1000 bytes");
  expect(unavailable).toContain("Effective input and output unavailable");
  expect(unavailable).not.toContain("EFFECTIVE_INPUT");
  expect(missing).toContain("Model call not found");
  expect(missing).toContain("3 older calls are unavailable");
  expect(missing).not.toContain("This model call expired");
  expect(missing).not.toContain("Sensitive model data");
});

test("complete capture renders the actual provider-incomplete response and diagnostics", () => {
  const metadata = metadataFixture({ providerStatus: "incomplete" });
  const record = recordFixture(metadata, {
    output: { response: { text: "RECEIVED_PROVIDER_BODY" } },
    providerResult: { responseId: "response_incomplete_1", finishReason: "max_output_tokens", httpStatus: 200 }
  });
  const html = renderToStaticMarkup(
    <WorkspaceModelCallDetailView
      initialState={{ status: "ready", data: { modelCall: metadata, record, availability: { state: "current" } } }}
      modelCallId="wmc_1"
      workspaceId="workspace_trace"
    />
  );
  expect(html).toContain("Complete capture");
  expect(html).toContain("Provider status");
  expect(html).toContain("incomplete");
  expect(html).toContain("RECEIVED_PROVIDER_BODY");
  expect(html).toContain("finishReason");
  expect(html).toContain("max_output_tokens");
  expect(html).not.toContain("Incomplete capture rejected");
});

function metadataFixture(overrides: Partial<WorkspaceModelCallMetadata> = {}): WorkspaceModelCallMetadata {
  return {
    modelCallId: "wmc_1", workspaceId: "workspace_trace", origin: { kind: "persona_chat", attempt: 1 },
    provider: "ark", modelRef: "doubao-pro", endpointPath: "/responses", providerSurfaceId: "persona.reply.generate.v1",
    promptTemplateId: "prompt.test.v1", promptVersion: "test-prompt-v1", contentHash: "a".repeat(64), experimentArm: "baseline",
    promptContractId: "persona-chat.contract.v1", supplyLayoutId: "persona-chat.supply.v1", responseSchemaId: "persona-chat.response.v1",
    policyVersion: "policy.v1", startedAt: "2026-07-12T01:00:00.000Z", completedAt: "2026-07-12T01:00:01.250Z",
    durationMs: 1250, status: "succeeded", providerStatus: "completed", providerResponseId: "response_1", captureState: "payload_ready",
    tokenUsage: { inputTokens: 20, outputTokens: 8, totalTokens: 28 }, parameters: { reasoningEffort: "medium", maxOutputTokens: 1024, stream: false },
    ...overrides
  };
}

function recordFixture(metadata = metadataFixture(), overrides: Partial<WorkspaceModelCallRecord> = {}): WorkspaceModelCallRecord {
  const { captureState, captureFailure, ...shared } = metadata;
  void captureState;
  void captureFailure;
  return {
    ...shared, schemaVersion: "workspace-model-call-record.v1",
    capture: { state: "complete", completeRecordSha256: "b".repeat(64), redactionVersion: "model-call-redaction.v1", recoveryCopy: { state: "ready", sha256: "c".repeat(64) } },
    input: { instructions: "EFFECTIVE_INPUT", messagesOrStructuredInput: [{ role: "user", content: "Hello" }], tools: [{ name: "search_memory" }], parameters: metadata.parameters },
    output: { response: { text: "MODEL_OUTPUT" }, modelToolCalls: [] },
    providerResult: { responseId: "response_1", finishReason: "stop", httpStatus: 200 },
    ...overrides
  };
}
