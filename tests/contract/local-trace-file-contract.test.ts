import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createLocalTraceWriter, readLocalTraceConfig } from "@persona-agent/local-trace";

const testRoots: string[] = [];

describe("local trace file contract", () => {
  afterEach(async () => {
    await Promise.all(testRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
  });

  it("writes one model-call JSON object per line without a standalone local trace schema version", async () => {
    const workspaceDirectory = await makeTmpWorkspace("contract-model-call");
    const writer = await createLocalTraceWriter(
      readLocalTraceConfig({
        PERSONA_LOCAL_TRACE_ENABLED: "true",
        PERSONA_LOCAL_WORKSPACE_DIR: workspaceDirectory,
        PERSONA_LOCAL_TRACE_CAPTURE: "full"
      })
    );

    await writer.writeModelCall({
      timestamp: "2026-06-27T06:30:12.123Z",
      traceId: "trace_req_123",
      workspaceId: "ws_contract",
      operation: "window_extraction",
      providerSurfaceId: "window_extraction.core",
      promptTemplateId: "window_extraction_core_v1",
      jsonSchemaId: "core_window_output_v1",
      schemaName: "core_window_output_v1",
      policyVersion: "provider_policy_v1",
      provider: "responses_api",
      model: "ep-redacted",
      requestId: "req_123",
      providerResponseId: "resp_123",
      latencyMs: 1420,
      tokenUsage: { totalTokens: 980 },
      status: "succeeded",
      input: {
        schemaName: "core_window_output_v1",
        headers: {
          Authorization: "Bearer secret",
          "x-safe": "visible"
        },
        apiKey: "secret-key"
      },
      output: { id: "resp_123", status: "completed" }
    });
    await writer.flush?.();

    const traceFile = resolve(workspaceDirectory, ".persona/trace/model-calls.jsonl");
    expect(existsSync(traceFile)).toBe(true);
    const lines = readFileSync(traceFile, "utf8").trim().split("\n");
    expect(lines).toHaveLength(1);
    const record = JSON.parse(lines[0] ?? "{}");

    expect(record).toMatchObject({
      timestamp: "2026-06-27T06:30:12.123Z",
      traceId: "trace_req_123",
      workspaceId: "ws_contract",
      operation: "window_extraction",
      providerSurfaceId: "window_extraction.core",
      promptTemplateId: "window_extraction_core_v1",
      jsonSchemaId: "core_window_output_v1",
      schemaName: "core_window_output_v1",
      provider: "responses_api",
      model: "ep-redacted",
      requestId: "req_123",
      providerResponseId: "resp_123",
      latencyMs: 1420,
      tokenUsage: { totalTokens: 980 },
      status: "succeeded",
      output: { id: "resp_123", status: "completed" }
    });
    expect(record).not.toHaveProperty("schemaVersion");
    expect(record.input.headers.Authorization).toBe("[redacted]");
    expect(record.input.headers["x-safe"]).toBe("visible");
    expect(record.input.apiKey).toBe("[redacted]");
  });
});

async function makeTmpWorkspace(label: string): Promise<string> {
  const root = resolve(process.cwd(), "tmp", `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(root, { recursive: true });
  testRoots.push(root);
  return root;
}
