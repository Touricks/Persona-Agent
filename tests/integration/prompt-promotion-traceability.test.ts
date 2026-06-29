import { describe, expect, it } from "vitest";

import { buildProviderTraceRecord } from "@persona-agent/ai";
import { providerTraceRecordSchema } from "@persona-agent/contracts";

describe("prompt promotion traceability", () => {
  it("carries prompt promotion identity in provider traces without leaking secrets", () => {
    const trace = buildProviderTraceRecord({
      workspaceId: "ws_prompt_trace",
      providerTraceId: "trace_prompt_promotion",
      provider: "responses_api",
      model: "endpoint_prompt_trace",
      requestId: "req_prompt_trace",
      domain: "core",
      schemaVersion: "core_window_output_v1",
      policyVersion: "provider_policy_v1",
      evidenceWindowId: "win_prompt-trace",
      requestBody: {
        headers: {
          Authorization: "Bearer secret-token"
        }
      },
      rawOutput: {
        status: "ok"
      },
      validationStatus: "schema_valid",
      promptPromotion: {
        providerSurfaceId: "window_extraction.core",
        promptTemplateId: "window_extraction_core_v1",
        jsonSchemaId: "core_window_output_v1",
        schemaVersion: "core_window_output_v1",
        policyVersion: "provider_policy_v1",
        runtimeParserRef: "@persona-agent/contracts/coreWindowOutputSchema",
        migrationDisposition: "mirror_for_experimentation",
        promotionId: "promotion_window_extraction_core_20260628_001",
        externalImmutableReference: "langsmith://prompts/window-extraction-core/commits/20260628abcdef",
        localArtifactReference: "packages/provider-surface/src/prompts/window-extraction-core.ts"
      },
      createdAt: "2026-06-28T00:00:00.000Z"
    });

    expect(JSON.stringify(trace)).not.toContain("secret-token");
    expect(providerTraceRecordSchema.parse(trace).promptPromotion).toMatchObject({
      providerSurfaceId: "window_extraction.core",
      promptTemplateId: "window_extraction_core_v1",
      promotionId: "promotion_window_extraction_core_20260628_001"
    });
  });
});
