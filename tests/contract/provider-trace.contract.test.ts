import { describe, expect, it } from "vitest";

import {
  providerTraceRecordSchema,
  providerTraceRuntimeStatusSchema,
  providerTraceAuditStatusSchema
} from "@persona-agent/contracts";

describe("ProviderTrace contracts", () => {
  it("accepts parsed, rejected, and failed trace states", () => {
    expect(providerTraceRuntimeStatusSchema.options).toEqual(["parsed", "rejected", "failed"]);
    expect(providerTraceAuditStatusSchema.options).toEqual(["raw_stored", "raw_rejected", "error_only"]);

    expect(
      providerTraceRecordSchema.parse({
        id: "trace_contract",
        workspaceId: "ws_contract",
        provider: "responses_api",
        model: "endpoint_contract",
        requestId: "req_contract",
        providerResponseId: "resp_contract",
        domain: "core",
        schemaVersion: "core_window_output_v1",
        policyVersion: "provider_policy_v1",
        evidenceWindowId: "win_contract",
        requestBody: { model: "endpoint_contract" },
        rawOutput: { status: "ok" },
        validationStatus: "schema_valid",
        traceStatus: "parsed",
        parseStatus: "schema_valid",
        rawOutputAuditStatus: "raw_stored",
        retryCount: 0,
        tokenCost: 7,
        latencyMs: 12,
        createdAt: "2026-06-27T00:00:00.000Z"
      })
    ).toMatchObject({
      traceStatus: "parsed",
      rawOutputAuditStatus: "raw_stored"
    });
  });
});
