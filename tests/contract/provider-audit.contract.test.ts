import { describe, expect, it } from "vitest";

import { providerTraceListResponseSchema } from "@persona-agent/contracts";

describe("provider audit contract", () => {
  it("returns redacted provider trace summaries without secrets", () => {
    const response = providerTraceListResponseSchema.parse({
      data: {
        providerTraces: [
          {
            id: "trace_audit",
            workspaceId: "ws_audit",
            provider: "responses_api",
            model: "endpoint_audit",
            requestId: "req_audit",
            providerResponseId: "resp_audit",
            domain: "core",
            schemaVersion: "core_window_output_v1",
            policyVersion: "provider_policy_v1",
            evidenceWindowId: "win_audit",
            traceStatus: "parsed",
            parseStatus: "schema_valid",
            rawOutputAuditStatus: "raw_stored",
            retryCount: 0,
            latencyMs: 10,
            createdAt: "2026-06-27T00:00:00.000Z"
          }
        ]
      }
    });

    expect(JSON.stringify(response)).not.toContain("TEXT_API_KEY");
    expect(response.data.providerTraces[0]).toMatchObject({
      traceStatus: "parsed",
      rawOutputAuditStatus: "raw_stored"
    });
  });
});
