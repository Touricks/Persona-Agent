import { describe, expect, it } from "vitest";

import { createPostgresEvidenceRepository } from "@persona-agent/db";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";
import { seedProviderExtractionWorkspace } from "../helpers/provider-extraction.js";

describe("provider output formal evidence boundary", () => {
  it("does not create ObservationRecord from contract-invalid provider output", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresEvidenceRepository(database);
      await seedProviderExtractionWorkspace(database, { workspaceId: "ws_provider_no_formal" });

      await repository.saveProviderTrace({
        id: "trace_no_formal",
        workspaceId: "ws_provider_no_formal",
        provider: "responses_api",
        model: "endpoint_test",
        requestId: "req_no_formal",
        providerResponseId: "resp_no_formal",
        domain: "core",
        schemaVersion: "core_window_output_v1",
        policyVersion: "provider_policy_v1",
        evidenceWindowId: "win_no_formal",
        requestBody: { model: "endpoint_test" },
        rawOutput: { confidence: 1 },
        validationStatus: "schema_invalid",
        traceStatus: "rejected",
        parseStatus: "parse_rejected",
        rawOutputAuditStatus: "raw_rejected",
        redactedError: { code: "provider_contract_invalid", message: "forbidden field" },
        retryCount: 0,
        createdAt: new Date("2026-06-27T00:00:00.000Z")
      });

      await expect(repository.listObservationRecords("ws_provider_no_formal", "person_no_formal")).resolves.toHaveLength(0);
    });
  });
});
