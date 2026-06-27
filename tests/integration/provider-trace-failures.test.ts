import { describe, expect, it } from "vitest";

import { createPostgresEvidenceRepository } from "@persona-agent/db";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";
import { seedProviderExtractionWorkspace } from "../helpers/provider-extraction.js";

describe("ProviderTrace failure states", () => {
  it.each(["provider_unavailable", "provider_timeout"] as const)("persists %s as failed audit state", async (code) => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresEvidenceRepository(database);
      const workspaceId = `ws_${code.replace("provider_", "provider-")}`;
      const traceId = `trace_${code}`;
      await seedProviderExtractionWorkspace(database, { workspaceId });

      await repository.saveProviderTrace({
        id: traceId,
        workspaceId,
        provider: "responses_api",
        model: "endpoint_test",
        requestId: `req_${code}`,
        domain: "core",
        schemaVersion: "core_window_output_v1",
        policyVersion: "provider_policy_v1",
        evidenceWindowId: "win_failure",
        requestBody: { model: "endpoint_test" },
        rawOutput: null,
        validationStatus: "validation_failed",
        traceStatus: "failed",
        parseStatus: "provider_failed",
        rawOutputAuditStatus: "error_only",
        redactedError: { code, message: "provider failed" },
        retryCount: 1,
        createdAt: new Date("2026-06-27T00:00:00.000Z")
      });

      await expect(repository.getProviderTrace(workspaceId, traceId)).resolves.toMatchObject({
        traceStatus: "failed",
        rawOutputAuditStatus: "error_only"
      });
    });
  });
});
