import { describe, expect, it } from "vitest";

import { createPostgresEvidenceRepository } from "@persona-agent/db";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";
import { seedProviderExtractionWorkspace } from "../helpers/provider-extraction.js";

describe("ProviderTrace rejection persistence", () => {
  it("persists schema rejection state without formal evidence rows", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresEvidenceRepository(database);
      await seedProviderExtractionWorkspace(database, { workspaceId: "ws_provider_reject" });

      await repository.saveProviderTrace({
        id: "trace_reject",
        workspaceId: "ws_provider_reject",
        provider: "responses_api",
        model: "endpoint_test",
        requestId: "req_reject",
        providerResponseId: "resp_reject",
        domain: "core",
        schemaVersion: "core_window_output_v1",
        policyVersion: "provider_policy_v1",
        evidenceWindowId: "win_reject",
        requestBody: { model: "endpoint_test" },
        rawOutput: { freeDimension: [] },
        validationStatus: "schema_invalid",
        traceStatus: "rejected",
        parseStatus: "parse_rejected",
        rawOutputAuditStatus: "raw_rejected",
        redactedError: { code: "provider_contract_invalid", message: "schema rejected" },
        retryCount: 0,
        createdAt: new Date("2026-06-27T00:00:00.000Z")
      });

      await expect(repository.listObservationRecords("ws_provider_reject", "person_reject")).resolves.toHaveLength(0);
      await expect(repository.listProviderTraceSummaries({ workspaceId: "ws_provider_reject" })).resolves.toEqual([
        expect.objectContaining({
          id: "trace_reject",
          traceStatus: "rejected",
          rawOutputAuditStatus: "raw_rejected"
        })
      ]);
    });
  });
});
