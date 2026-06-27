import { describe, expect, it } from "vitest";

import {
  createPostgresEvidenceRepository,
  createPostgresImportRepository
} from "@persona-agent/db";
import { createQueueRuntimeRegistry } from "../../apps/worker/src/runtime/queue-registry.js";
import { redisConnectionOptions } from "../../apps/worker/src/runtime/redis.js";
import {
  runWindowExtractionOrchestrationJob,
  createWindowExtractionRepositoryDependencies
} from "../../apps/worker/src/jobs/window-extraction-orchestration.js";
import { redisUrl, uniqueQueuePrefix, withMigratedDatabase } from "../helpers/queue-runtime.js";
import {
  seedProviderExtractionLens,
  seedProviderExtractionSource,
  seedProviderExtractionWindow
} from "../helpers/provider-extraction.js";

describe("provider extraction continuation", () => {
  it("enqueues observation-validation only after ProviderTrace persistence succeeds", async () => {
    await withMigratedDatabase(async (database) => {
      const prefix = uniqueQueuePrefix("provider-continuation");
      const queueRegistry = createQueueRuntimeRegistry({ connection: redisConnectionOptions(redisUrl()), prefix });
      const workspaceId = "ws_provider-continue";
      const sourceDocumentId = "src_provider-continue";
      const messageId = "msg_provider-continue";
      const windowId = "win_provider-continue";
      const lensId = "lens_provider-continue";
      const personId = "person_provider-continue";
      await seedProviderExtractionSource(database, { workspaceId, sourceDocumentId, messageId });
      await seedProviderExtractionLens(database, { workspaceId, lensId, personId });
      await seedProviderExtractionWindow(database, { workspaceId, sourceDocumentId, windowId, messageId, personId });

      try {
        await runWindowExtractionOrchestrationJob(
          {
            workspaceId,
            sourceDocumentId,
            analysisLensId: lensId,
            windowIds: [windowId],
            targetPersonIds: [personId],
            domains: ["core"],
            schemaVersion: "core_window_output_v1",
            policyVersion: "provider_policy_v1",
            correlationId: "req_continue"
          },
          createWindowExtractionRepositoryDependencies({
            database,
            evidenceRepository: createPostgresEvidenceRepository(database),
            importRepository: createPostgresImportRepository(database),
            queueRegistry,
            providerClient: {
              async createJsonResponse() {
                return {
                  responseId: "resp_continue",
                  requestId: "req_continue",
                  outputText:
                    '{"status":"ok","valueObservations":{"core_motivation":[{"claim":"Evidence first.","evidence":[{"messageId":"msg_provider-continue","quote":"Evidence first."}]}]}}',
                  rawResponse: { status: "ok" },
                  requestBody: { model: "endpoint_test" },
                  tokenCost: 9
                };
              }
            },
            providerModel: "endpoint_test",
            now: () => "2026-06-27T00:00:00.000Z"
          })
        );

        await expect(queueRegistry.getQueue("observation-validation").getJob("validate-trace_req_continue")).resolves.toBeTruthy();
      } finally {
        await queueRegistry.close();
      }
    });
  });
});
