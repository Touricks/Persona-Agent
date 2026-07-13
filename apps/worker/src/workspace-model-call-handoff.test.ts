// S1 contract tests for the storage-free transport-to-coordinator handoff. S2 owns durable persistence.
import { afterEach, expect, test, vi } from "vitest";
import { ArkResponsesClient, type ArkCallTraceEvent } from "@persona-memory/ai/client";
import { runWithWorkspaceModelCallContext, type WorkspaceModelCallOrigin } from "./provider-call-context";
import {
  createWorkspaceModelCallHandoffHook,
  type WorkspaceModelCallCaptureHandoff
} from "./workspace-model-call-handoff";

const promptIdentity = {
  providerSurfaceId: "persona.reply.generate.v1",
  promptTemplateId: "prompt.persona.reply.generate.v1",
  promptVersion: "persona-reply-generate-v1",
  contentHash: "sha256:abc",
  experimentArm: "baseline",
  promptContractId: "persona.reply.generate.contract.status_locked.v1",
  supplyLayoutId: "persona.reply.generate.supply.persona_identity_between_system_task.v1",
  responseSchemaId: "schema.persona.reply.generate.output.v1",
  policyVersion: "persona-memory-v10-p0"
} as const;

const origins: readonly WorkspaceModelCallOrigin[] = [
  { kind: "persona_chat.retrieval_loop", sessionId: "sess_1", userMessageId: "msg_1" },
  { kind: "persona_chat.final_reply", sessionId: "sess_1", userMessageId: "msg_1" },
  { kind: "profile_build.extraction", profileBuildRunId: "run_1", section: "role_profile" },
  { kind: "profile_build.merge", profileBuildRunId: "run_1" },
  { kind: "chat_session.summarize", sessionId: "sess_1" }
];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("hands each required workspace-owned origin to the coordinator with terminal transport and immutable prompt identity", async () => {
  const received: WorkspaceModelCallCaptureHandoff[] = [];
  const hook = createWorkspaceModelCallHandoffHook({ handoff: async (input) => void received.push(input) });

  for (const origin of origins) {
    await runWithWorkspaceModelCallContext({ workspaceId: "ws_1", origin }, async () => {
      await hook(traceEvent());
    });
  }

  expect(received).toHaveLength(origins.length);
  expect(received.map((entry) => entry.origin)).toEqual(origins.map((origin) => ({ ...origin, attempt: 1 })));
  expect(received.every((entry) => entry.workspaceId === "ws_1" && entry.attempt === 1)).toBe(true);
  expect(received[0]?.promptIdentity).toEqual(promptIdentity);
  expect(received[0]?.transport).toMatchObject({
    status: "succeeded",
    startedAt: "2026-07-12T10:00:00.000Z",
    completedAt: "2026-07-12T10:00:00.042Z",
    durationMs: 42
  });
});

test("does not hand off system probes or calls that lack a workspace operation", async () => {
  const received: WorkspaceModelCallCaptureHandoff[] = [];
  const hook = createWorkspaceModelCallHandoffHook({ handoff: async (input) => void received.push(input) });

  await hook(traceEvent());
  await runWithWorkspaceModelCallContext({ workspaceId: "ws_1", origin: origins[0]! }, async () => {
    await hook(traceEvent({ traceContext: { ...promptIdentity, captureScope: "system" } }));
  });

  expect(received).toEqual([]);
});

test("starts a 120ms coordinator handoff without delaying the terminal provider response", async () => {
  vi.useFakeTimers();
  let handoffCalls = 0;
  const hook = createWorkspaceModelCallHandoffHook({
    handoff: () =>
      new Promise<void>((resolve) => {
        handoffCalls += 1;
        setTimeout(resolve, 120);
      })
  });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(successResponse()));
  const client = new ArkResponsesClient(clientConfig(), { onCall: hook });
  let outcome: "pending" | "resolved" | "rejected" = "pending";
  void runWithWorkspaceModelCallContext({ workspaceId: "ws_1", origin: origins[0]! }, () => client.generateStructuredJson(structuredRequest()))
    .then(() => {
      outcome = "resolved";
    })
    .catch(() => {
      outcome = "rejected";
    });

  await vi.advanceTimersByTimeAsync(0);

  expect(handoffCalls).toBe(1);
  expect(outcome).toBe("resolved");

  await vi.advanceTimersByTimeAsync(120);
});

test("a rejected detached handoff is consumed and never fails the provider response", async () => {
  vi.useFakeTimers();
  const hook = createWorkspaceModelCallHandoffHook({
    handoff: () =>
      new Promise<void>((_resolve, reject) => {
        setTimeout(() => reject(new Error("coordinator unavailable")), 120);
      })
  });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(successResponse()));
  const client = new ArkResponsesClient(clientConfig(), { onCall: hook });
  let outcome: "pending" | "resolved" | "rejected" = "pending";
  void runWithWorkspaceModelCallContext({ workspaceId: "ws_1", origin: origins[0]! }, () => client.generateStructuredJson(structuredRequest()))
    .then(() => {
      outcome = "resolved";
    })
    .catch(() => {
      outcome = "rejected";
    });

  await vi.advanceTimersByTimeAsync(0);
  expect(outcome).toBe("resolved");

  // The rejection runs after the response has returned. Vitest would fail this test on an unhandled one.
  await vi.advanceTimersByTimeAsync(120);
  expect(outcome).toBe("resolved");
});

function traceEvent(overrides: Partial<ArkCallTraceEvent> = {}): ArkCallTraceEvent {
  return {
    endpointPath: "/api/v3/responses",
    modelRef: "endpoint_test",
    startedAt: "2026-07-12T10:00:00.000Z",
    completedAt: "2026-07-12T10:00:00.042Z",
    durationMs: 42,
    status: "succeeded",
    httpStatus: 200,
    providerStatus: "completed",
    providerResponseId: "resp_1",
    requestBody: {},
    responseBody: {},
    traceContext: { ...promptIdentity },
    ...overrides
  };
}

function clientConfig() {
  return {
    apiKey: "test-api-key",
    baseUrl: "https://provider.example/api/v3/responses",
    endpointId: "endpoint_test",
    timeoutMs: 1_000
  };
}

function structuredRequest() {
  return {
    instructions: "system\n\ntask",
    providerInput: { question: "hello" },
    schemaName: "schema.example.output.v1",
    jsonSchema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false },
    traceContext: { ...promptIdentity }
  };
}

function successResponse(): Response {
  return new Response(JSON.stringify({
    id: "resp_1",
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ ok: true }) }] }]
  }), { status: 200, headers: { "content-type": "application/json" } });
}
