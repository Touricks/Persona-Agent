import { expect, test, vi } from "vitest";
import type { WorkspaceModelCallMetadata, WorkspaceModelCallRecord } from "@persona-memory/contracts";

import {
  buildWorkspaceModelCallDetailPath,
  buildWorkspaceModelCallListPath,
  getWorkspaceModelCall,
  listWorkspaceModelCalls
} from "./workspace-model-call-client";

test("builds only canonical model-call URLs and preserves filters with cursor", () => {
  expect(buildWorkspaceModelCallListPath("workspace trace", {
    cursor: "cursor value",
    from: "2026-07-12T01:00:00.000Z",
    limit: 25,
    modelRef: "ark model",
    providerSurfaceId: "persona.reply.generate.v1",
    status: "failed",
    to: "2026-07-12T02:00:00.000Z"
  })).toBe(
    "/api/workspaces/workspace%20trace/trace/model-calls?limit=25&cursor=cursor+value&status=failed&modelRef=ark+model&providerSurfaceId=persona.reply.generate.v1&from=2026-07-12T01%3A00%3A00.000Z&to=2026-07-12T02%3A00%3A00.000Z"
  );
  expect(buildWorkspaceModelCallDetailPath("workspace trace", "call one")).toBe(
    "/api/workspaces/workspace%20trace/trace/model-calls/call%20one"
  );
});

test("parses a body-free canonical metadata page", async () => {
  const fetcher = vi.fn().mockResolvedValue(jsonResponse({
    modelCalls: [metadataFixture()],
    nextCursor: "next_cursor",
    availability: { state: "current", detail: { retention: { reason: null, unavailableCount: 0 } } }
  }));
  const result = await listWorkspaceModelCalls("workspace_trace", {}, { fetcher });

  expect(result).toMatchObject({ status: "ready", data: { modelCalls: [{ modelCallId: "wmc_1" }], nextCursor: "next_cursor" } });
  expect(fetcher).toHaveBeenCalledWith("/api/workspaces/workspace_trace/trace/model-calls", expect.objectContaining({ cache: "no-store" }));
  expect(JSON.stringify(result)).not.toContain("SECRET_INPUT");
});

test("parses canonical detail and never requests a legacy or recovery path", async () => {
  const metadata = metadataFixture();
  const record = recordFixture(metadata);
  const fetcher = vi.fn().mockResolvedValue(jsonResponse({ modelCall: metadata, record, availability: { state: "current" } }));
  const result = await getWorkspaceModelCall("workspace_trace", "wmc_1", { fetcher });

  expect(result).toMatchObject({ status: "ready", data: { record: { input: { instructions: "EFFECTIVE_INPUT" } } } });
  expect(fetcher.mock.calls[0]?.[0]).toBe("/api/workspaces/workspace_trace/trace/model-calls/wmc_1");
});

test("maps typed missing-id retention context without inventing per-call expiry", async () => {
  const fetcher = vi.fn().mockResolvedValue(jsonResponse({
    error: {
      code: "WORKSPACE_MODEL_CALL_NOT_FOUND",
      details: {
        traceAvailability: {
          state: "current",
          detail: { retention: { reason: "retention_expired", unavailableCount: 4 } }
        }
      }
    }
  }, 404));
  const result = await getWorkspaceModelCall("workspace_trace", "unknown", { fetcher });

  expect(result).toMatchObject({
    status: "unavailable",
    code: "WORKSPACE_MODEL_CALL_NOT_FOUND",
    statusCode: 404,
    traceAvailability: { state: "current" }
  });
});

test("returns typed network and invalid-response states", async () => {
  const network = await listWorkspaceModelCalls("workspace_trace", {}, { fetcher: vi.fn().mockRejectedValue(new Error("offline")) });
  const invalid = await listWorkspaceModelCalls("workspace_trace", {}, { fetcher: vi.fn().mockResolvedValue(jsonResponse({ oldTrace: [] })) });
  expect(network).toEqual({ status: "unavailable", code: "network_error" });
  expect(invalid).toEqual({ status: "unavailable", code: "response_invalid" });
});

export function metadataFixture(overrides: Partial<WorkspaceModelCallMetadata> = {}): WorkspaceModelCallMetadata {
  return {
    modelCallId: "wmc_1",
    workspaceId: "workspace_trace",
    origin: { kind: "persona_chat", attempt: 1 },
    provider: "ark",
    modelRef: "doubao-pro",
    endpointPath: "/responses",
    providerSurfaceId: "persona.reply.generate.v1",
    promptTemplateId: "prompt.test.v1",
    promptVersion: "test-prompt-v1",
    contentHash: "a".repeat(64),
    experimentArm: "baseline",
    promptContractId: "persona-chat.contract.v1",
    supplyLayoutId: "persona-chat.supply.v1",
    responseSchemaId: "persona-chat.response.v1",
    policyVersion: "policy.v1",
    startedAt: "2026-07-12T01:00:00.000Z",
    completedAt: "2026-07-12T01:00:01.250Z",
    durationMs: 1250,
    status: "succeeded",
    providerStatus: "completed",
    providerResponseId: "response_1",
    captureState: "payload_ready",
    tokenUsage: { inputTokens: 20, outputTokens: 8, totalTokens: 28 },
    parameters: { reasoningEffort: "medium", maxOutputTokens: 1024, stream: false },
    ...overrides
  };
}

export function recordFixture(metadata = metadataFixture(), overrides: Partial<WorkspaceModelCallRecord> = {}): WorkspaceModelCallRecord {
  const { captureState, captureFailure, ...shared } = metadata;
  void captureState;
  void captureFailure;
  return {
    ...shared,
    schemaVersion: "workspace-model-call-record.v1",
    capture: {
      state: "complete",
      completeRecordSha256: "b".repeat(64),
      redactionVersion: "model-call-redaction.v1",
      recoveryCopy: { state: "ready", sha256: "c".repeat(64) }
    },
    input: {
      instructions: "EFFECTIVE_INPUT",
      messagesOrStructuredInput: [{ role: "user", content: "Hello" }],
      tools: [{ name: "search_memory" }],
      parameters: metadata.parameters
    },
    output: { response: { text: "MODEL_OUTPUT" }, modelToolCalls: [] },
    providerResult: { responseId: "response_1", finishReason: "stop", httpStatus: 200 },
    ...overrides
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
