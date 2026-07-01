// Unit tests for local external model call JSONL trace output.
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  appendLocalModelCallTrace,
  loadLocalModelCallTraceConfig
} from "./local-model-call-trace";

test("local model call trace stays disabled by default", async () => {
  const traceRoot = await mkdtemp(join(tmpdir(), "persona-model-trace-disabled-"));
  const traceFilePath = join(traceRoot, ".persona", "traces", "model-calls.jsonl");

  try {
    await appendLocalModelCallTrace({ enabled: false, traceFilePath }, modelTraceEntry());

    expect(existsSync(traceFilePath)).toBe(false);
  } finally {
    await rm(traceRoot, { force: true, recursive: true });
  }
});

test("local model call trace appends JSONL and redacts secret-shaped fields", async () => {
  const traceRoot = await mkdtemp(join(tmpdir(), "persona-model-trace-enabled-"));
  const config = loadLocalModelCallTraceConfig({
    PERSONA_LOCAL_TRACE_ENABLED: "true",
    PERSONA_LOCAL_WORKSPACE_DIR: traceRoot
  });

  try {
    await appendLocalModelCallTrace(config, {
      ...modelTraceEntry(),
      request: {
        Authorization: "Bearer secret",
        body: {
          input: "visible prompt",
          TEXT_API_KEY: "secret-key"
        }
      }
    });
    const content = await readFile(join(traceRoot, ".persona", "traces", "model-calls.jsonl"), "utf8");
    const line = JSON.parse(content.trim()) as {
      request: { Authorization: string; body: { input: string; TEXT_API_KEY: string } };
    };

    expect(line.request.Authorization).toBe("[REDACTED]");
    expect(line.request.body.TEXT_API_KEY).toBe("[REDACTED]");
    expect(line.request.body.input).toBe("visible prompt");
  } finally {
    await rm(traceRoot, { force: true, recursive: true });
  }
});

test("local model call trace config rejects enabled trace without workspace directory", () => {
  expect(() => loadLocalModelCallTraceConfig({ PERSONA_LOCAL_TRACE_ENABLED: "1" })).toThrow(
    "PERSONA_LOCAL_TRACE_ENABLED requires PERSONA_LOCAL_WORKSPACE_DIR"
  );
});

// Builds a representative local model call trace entry.
function modelTraceEntry(): Parameters<typeof appendLocalModelCallTrace>[1] {
  return {
    completedAt: "2026-07-01T00:00:00.000Z",
    durationMs: 12,
    endpointPath: "https://provider.example/api/v3/responses",
    jsonSchemaId: "profile.extraction.v1",
    modelRef: "endpoint_profile",
    request: { body: { input: "prompt" } },
    response: { id: "response_1", status: "completed" },
    status: "succeeded",
    traceKind: "external_model_call"
  };
}
