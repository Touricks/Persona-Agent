// S2 capture boundary tests: configured/shape secrets are removed before the durable repository sees a
// record, and coordinator failure remains compatible with S1's detached best-effort hook.
import { expect, test } from "vitest";
import type { WorkspaceModelCallRepository } from "@persona-memory/db";
import type { WorkspaceModelCallCaptureHandoff } from "@persona-memory/ai/client";
import { buildWorkspaceModelCallCapture, createWorkspaceModelCallCaptureCoordinator } from "./workspace-model-call-capture";
import { createModelCallRedactor } from "./redact-secrets";

const handoff: WorkspaceModelCallCaptureHandoff = {
  workspaceId: "workspace_1",
  origin: { kind: "persona_chat.final_reply", sessionId: "session_1", userMessageId: "message_1", attempt: 1 },
  attempt: 1,
  promptIdentity: {
    providerSurfaceId: "persona.reply.generate.v1",
    promptTemplateId: "prompt.persona.reply.generate.v1",
    promptVersion: "v1",
    contentHash: "sha256:prompt",
    experimentArm: "baseline",
    promptContractId: "persona.reply.contract.v1",
    supplyLayoutId: "persona.reply.supply.v1",
    responseSchemaId: "schema.persona.reply.v1",
    policyVersion: "policy.v1"
  },
  transport: {
    endpointPath: "/api/v3/responses",
    modelRef: "endpoint_1",
    startedAt: "2026-07-12T10:00:00.000Z",
    completedAt: "2026-07-12T10:00:00.042Z",
    durationMs: 42,
    status: "failed",
    providerResponseId: null,
    requestBody: {
      instructions: "visible prompt with configured-secret-value",
      input: { message: "visible message", Authorization: "Bearer must-not-persist", nested: { databaseUrl: "postgresql://user:password@host/db" } },
      tools: [{ name: "memory_search", parameters: { token: "tool-token" } }],
      reasoning: { effort: "medium" },
      max_output_tokens: 256
    },
    error: { name: "ProviderError", message: "TEXT_API_KEY=configured-secret-value Cookie=private data:text/plain;base64,Zm9v" },
    traceContext: {}
  }
};

test("builds a complete redacted logical record while preserving intended prompt/input/output evidence", () => {
  const captured = buildWorkspaceModelCallCapture({
    modelCallId: "wmc_capture",
    handoff,
    redact: createModelCallRedactor({ TEXT_API_KEY: "configured-secret-value" })
  });
  const serialized = JSON.stringify(captured.logicalRecord);

  expect(captured.metadata).toMatchObject({ captureState: "payload_pending", status: "failed", workspaceId: "workspace_1" });
  expect(captured.metadata.parameters.maxOutputTokens).toBe(256);
  expect(captured.logicalRecord.input.parameters.maxOutputTokens).toBe(256);
  expect(captured.logicalRecord.input.messagesOrStructuredInput).toMatchObject({ message: "visible message", Authorization: "[REDACTED]" });
  expect(serialized).toContain("visible prompt");
  for (const secret of ["must-not-persist", "password@host", "tool-token", "configured-secret-value", "private", "Zm9v"]) {
    expect(serialized).not.toContain(secret);
  }
  expect(captured.logicalRecord.error?.message).toContain("[REDACTED]");
});

test("capture persistence removes configured secrets used as object keys", () => {
  const secret = "capture-key-secret-1234";
  const captured = buildWorkspaceModelCallCapture({
    modelCallId: "wmc_secret_key",
    handoff: {
      ...handoff,
      transport: {
        ...handoff.transport,
        requestBody: {
          input: { [`prompt-${secret}`]: "request-value" },
          usage: { input_tokens: 7 }
        },
        responseBody: {
          output: { [`result-${secret}`]: "response-value" },
          usage: { input_tokens: 7, output_tokens: 3, total_tokens: 10 }
        }
      }
    },
    redact: createModelCallRedactor({ TEXT_API_KEY: secret })
  });
  const serialized = JSON.stringify(captured);

  expect(serialized).not.toContain(secret);
  expect(serialized).toContain("[REDACTED_KEY_1]");
  expect(captured.metadata.tokenUsage).toEqual({ inputTokens: 7, outputTokens: 3, totalTokens: 10 });
});

test("coordinator reports a durable capture failure without exposing the thrown detail", async () => {
  const diagnostics: Array<{ code: string }> = [];
  const repository = {
    capture: async () => {
      throw new Error("TEXT_API_KEY=never-log-this");
    }
  } as unknown as WorkspaceModelCallRepository;
  const coordinator = createWorkspaceModelCallCaptureCoordinator({
    repository,
    newId: () => "wmc_failed_capture",
    onCaptureFailure: (diagnostic) => diagnostics.push({ code: diagnostic.code })
  });

  await expect(coordinator.handoff(handoff)).rejects.toThrow("never-log-this");
  expect(diagnostics).toEqual([{ code: "model_call_capture_enqueue_failed" }]);
});
