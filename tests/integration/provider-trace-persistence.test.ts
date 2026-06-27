import { describe, expect, it } from "vitest";

import { createPostgresEvidenceRepository } from "@persona-agent/db";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";
import { seedProviderExtractionWorkspace } from "../helpers/provider-extraction.js";

describe("ProviderTrace persistence", () => {
  it("persists parsed provider trace state through Postgres", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresEvidenceRepository(database);
      await seedProviderExtractionWorkspace(database, { workspaceId: "ws_provider_trace" });

      const row = await repository.saveProviderTrace({
        id: "trace_provider",
        workspaceId: "ws_provider_trace",
        provider: "responses_api",
        model: "endpoint_test",
        requestId: "req_provider",
        providerResponseId: "resp_provider",
        domain: "core",
        schemaVersion: "core_window_output_v1",
        policyVersion: "provider_policy_v1",
        evidenceWindowId: "win_provider",
        requestBody: { model: "endpoint_test" },
        rawOutput: { status: "ok" },
        validationStatus: "schema_valid",
        traceStatus: "parsed",
        parseStatus: "schema_valid",
        rawOutputAuditStatus: "raw_stored",
        retryCount: 0,
        tokenCost: 11,
        latencyMs: 22,
        createdAt: new Date("2026-06-27T00:00:00.000Z")
      });

      expect(row).toMatchObject({
        id: "trace_provider",
        traceStatus: "parsed",
        parseStatus: "schema_valid",
        rawOutputAuditStatus: "raw_stored"
      });
      await expect(repository.getProviderTrace("ws_provider_trace", "trace_provider")).resolves.toMatchObject({
        providerResponseId: "resp_provider",
        latencyMs: 22
      });
    });
  });
});
