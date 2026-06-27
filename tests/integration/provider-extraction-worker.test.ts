import { Queue } from "bullmq";
import { describe, expect, it } from "vitest";

import {
  createPostgresEvidenceRepository,
  createPostgresImportRepository
} from "@persona-agent/db";
import { createWorkerRuntimeRegistry } from "../../apps/worker/src/runtime/worker-registry.js";
import { redisConnectionOptions } from "../../apps/worker/src/runtime/redis.js";
import {
  createWindowExtractionOrchestrationHandler,
  createWindowExtractionRepositoryDependencies
} from "../../apps/worker/src/jobs/window-extraction-orchestration.js";
import {
  createQueueEvents,
  redisUrl,
  uniqueQueuePrefix,
  withMigratedDatabase
} from "../helpers/queue-runtime.js";
import {
  seedProviderExtractionLens,
  seedProviderExtractionSource,
  seedProviderExtractionWindow
} from "../helpers/provider-extraction.js";

describe("provider extraction worker", () => {
  it("consumes a real BullMQ provider extraction job and persists ProviderTrace", async () => {
    await withMigratedDatabase(async (database) => {
      const prefix = uniqueQueuePrefix("provider-worker");
      const workspaceId = "ws_provider-worker";
      const sourceDocumentId = "src_provider-worker";
      const messageId = "msg_provider-worker";
      const windowId = "win_provider-worker";
      const lensId = "lens_provider-worker";
      const personId = "person_provider-worker";
      await seedProviderExtractionSource(database, { workspaceId, sourceDocumentId, messageId });
      await seedProviderExtractionLens(database, { workspaceId, lensId, personId });
      await seedProviderExtractionWindow(database, { workspaceId, sourceDocumentId, windowId, messageId, personId });

      const connection = redisConnectionOptions(redisUrl());
      const evidenceRepository = createPostgresEvidenceRepository(database);
      const queue = new Queue("window-extraction-orchestration", { connection, prefix });
      const events = await createQueueEvents("window-extraction-orchestration", prefix);
      const dependencies = createWindowExtractionRepositoryDependencies({
        database,
        evidenceRepository,
        importRepository: createPostgresImportRepository(database),
        queueRegistry: { enqueue: async () => ({ jobId: "validate_trace_req_provider", enqueued: true }) },
        providerClient: providerBoundaryDouble(),
        providerModel: "endpoint_test",
        now: () => "2026-06-27T00:00:00.000Z"
      });
      const workerRegistry = createWorkerRuntimeRegistry({
        connection,
        prefix,
        queueNames: ["window-extraction-orchestration"],
        handlers: {
          "window-extraction-orchestration": createWindowExtractionOrchestrationHandler(dependencies)
        }
      });
      try {
        await Promise.all(workerRegistry.workers.map((worker) => worker.waitUntilReady()));
        const job = await queue.add("window-extraction-orchestration", {
          workspaceId,
          sourceDocumentId,
          analysisLensId: lensId,
          windowIds: [windowId],
          targetPersonIds: [personId],
          domains: ["core"],
          schemaVersion: "core_window_output_v1",
          policyVersion: "provider_policy_v1",
          correlationId: "req_provider"
        });
        await job.waitUntilFinished(events, 10_000);

        await expect(evidenceRepository.getProviderTrace(workspaceId, "trace_req_provider")).resolves.toMatchObject({
          traceStatus: "parsed",
          parseStatus: "schema_valid",
          rawOutputAuditStatus: "raw_stored"
        });
      } finally {
        await queue.close();
        await events.close();
        await workerRegistry.close();
      }
    });
  });
});

function providerBoundaryDouble() {
  return {
    async createJsonResponse() {
      return {
        responseId: "resp_provider",
        requestId: "req_provider",
        outputText:
          '{"status":"ok","valueObservations":{"core_motivation":[{"claim":"Evidence first.","evidence":[{"messageId":"msg_provider-worker","quote":"Evidence first."}]}]}}',
        rawResponse: { status: "ok" },
        requestBody: { model: "endpoint_test" },
        tokenCost: 9,
        latencyMs: 15
      };
    }
  };
}
