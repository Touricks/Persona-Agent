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

describe("provider extraction persistence failure", () => {
  it("does not enqueue observation-validation when ProviderTrace persistence fails", async () => {
    await withMigratedDatabase(async (database) => {
      const prefix = uniqueQueuePrefix("provider-persist-fail");
      const queueRegistry = createQueueRuntimeRegistry({ connection: redisConnectionOptions(redisUrl()), prefix });
      const workspaceId = "ws_provider-persist-fail";
      const sourceDocumentId = "src_provider-persist-fail";
      const messageId = "msg_provider-persist-fail";
      const windowId = "win_provider-persist-fail";
      const lensId = "lens_provider-persist-fail";
      const personId = "person_provider-persist-fail";
      await seedProviderExtractionSource(database, { workspaceId, sourceDocumentId, messageId });
      await seedProviderExtractionLens(database, { workspaceId, lensId, personId });
      await seedProviderExtractionWindow(database, { workspaceId, sourceDocumentId, windowId, messageId, personId });
      const evidenceRepository = {
        ...createPostgresEvidenceRepository(database),
        async saveProviderTrace() {
          throw new Error("provider trace persistence failed");
        }
      };

      try {
        await expect(
          runWindowExtractionOrchestrationJob(
            {
              workspaceId,
              sourceDocumentId,
              analysisLensId: lensId,
              windowIds: [windowId],
              targetPersonIds: [personId],
              domains: ["core"],
              schemaVersion: "core_window_output_v1",
              policyVersion: "provider_policy_v1",
              correlationId: "req_persist-fail"
            },
            createWindowExtractionRepositoryDependencies({
              database,
              evidenceRepository,
              importRepository: createPostgresImportRepository(database),
              queueRegistry,
              providerClient: {
                async createJsonResponse() {
                  return {
                    responseId: "resp_persist_fail",
                    requestId: "req_persist-fail",
                    outputText:
                      '{"status":"ok","valueObservations":{"core_motivation":[{"claim":"Evidence first.","evidence":[{"messageId":"msg_provider-persist-fail","quote":"Evidence first."}]}]}}',
                    rawResponse: { status: "ok" },
                    requestBody: { model: "endpoint_test" }
                  };
                }
              },
              providerModel: "endpoint_test",
              now: () => "2026-06-27T00:00:00.000Z"
            })
          )
        ).rejects.toThrow();
        await expect(queueRegistry.getQueue("observation-validation").getJob("validate-trace_req_persist-fail")).resolves.toBeFalsy();
      } finally {
        await queueRegistry.close();
      }
    });
  });
});
