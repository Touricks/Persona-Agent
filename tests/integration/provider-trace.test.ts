import { describe, expect, it } from "vitest";

import { providerTraceTable } from "@persona-agent/db";
import { buildProviderTraceRecord } from "@persona-agent/ai";

describe("Provider trace storage", () => {
  it("redacts request secrets and stores raw output as candidate trace data", () => {
    const record = buildProviderTraceRecord({
      workspaceId: "ws_test",
      providerTraceId: "trace_test",
      provider: "openai-compatible",
      model: "provider-model",
      requestId: "req_provider",
      domain: "core",
      schemaVersion: "core_window_v1",
      evidenceWindowId: "win_test",
      requestBody: {
        headers: {
          Authorization: "Bearer secret-token",
          "Content-Type": "application/json"
        },
        body: {
          model: "provider-model",
          messages: [{ role: "user", content: "Extract observations." }]
        }
      },
      rawOutput: {
        status: "ok",
        valueObservations: {}
      },
      validationStatus: "candidate",
      createdAt: "2026-06-27T00:00:00.000Z"
    });

    expect(providerTraceTable).toBeDefined();
    expect(JSON.stringify(record.requestBody)).not.toContain("secret-token");
    expect(record.requestBody).toMatchObject({
      headers: {
        Authorization: "[redacted]"
      }
    });
    expect(record).toMatchObject({
      id: "trace_test",
      workspaceId: "ws_test",
      evidenceWindowId: "win_test",
      validationStatus: "candidate",
      rawOutput: {
        status: "ok"
      }
    });
  });
});
