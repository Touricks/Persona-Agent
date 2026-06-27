import { Queue } from "bullmq";
import { describe, expect, it } from "vitest";

import { createPostgresEvidenceRepository, createPostgresImportRepository } from "@persona-agent/db";
import {
  createObservationValidationHandler,
  createObservationValidationRepositoryDependencies
} from "../../apps/worker/src/jobs/observation-validation.js";
import { redisConnectionOptions } from "../../apps/worker/src/runtime/redis.js";
import { createWorkerRuntimeRegistry } from "../../apps/worker/src/runtime/worker-registry.js";
import { createQueueEvents, redisUrl, uniqueQueuePrefix, withMigratedDatabase } from "../helpers/queue-runtime.js";
import { seedProviderExtractionSource, seedProviderExtractionWindow } from "../helpers/provider-extraction.js";

describe("observation validation from provider trace", () => {
  it("consumes a real queue job, reads candidate data by ProviderTrace id, and writes formal evidence", async () => {
    await withMigratedDatabase(async (database) => {
      const prefix = uniqueQueuePrefix("observation-provider-trace");
      const workspaceId = "ws_observation-provider-trace";
      const sourceDocumentId = "src_observation-provider-trace";
      const messageId = "msg_observation-provider-trace";
      const windowId = "win_observation-provider-trace";
      const personId = "person_observation-provider-trace";
      const providerTraceId = "trace_observation-provider-trace";

      await seedProviderExtractionSource(database, { workspaceId, sourceDocumentId, messageId });
      await seedProviderExtractionWindow(database, { workspaceId, sourceDocumentId, windowId, messageId, personId });

      const evidenceRepository = createPostgresEvidenceRepository(database);
      await evidenceRepository.saveProviderTrace({
        id: providerTraceId,
        workspaceId,
        provider: "responses_api",
        model: "endpoint_test",
        requestId: "req_observation-provider-trace",
        providerResponseId: "resp_observation-provider-trace",
        domain: "core",
        schemaVersion: "core_window_output_v1",
        policyVersion: "provider_policy_v1",
        evidenceWindowId: windowId,
        requestBody: { model: "endpoint_test" },
        rawOutput: {
          status: "ok",
          valueObservations: {
            core_motivation: [
              {
                claim: "Evidence first.",
                evidence: [{ messageId, quote: "Evidence first." }]
              }
            ]
          }
        },
        validationStatus: "schema_valid",
        traceStatus: "parsed",
        parseStatus: "schema_valid",
        rawOutputAuditStatus: "raw_stored",
        retryCount: 0,
        tokenCost: 9,
        latencyMs: 15,
        createdAt: new Date("2026-06-27T00:00:00.000Z")
      });

      const connection = redisConnectionOptions(redisUrl());
      const queue = new Queue("observation-validation", { connection, prefix });
      const events = await createQueueEvents("observation-validation", prefix);
      const workerRegistry = createWorkerRuntimeRegistry({
        connection,
        prefix,
        queueNames: ["observation-validation"],
        handlers: {
          "observation-validation": createObservationValidationHandler(
            createObservationValidationRepositoryDependencies({
              evidenceRepository,
              importRepository: createPostgresImportRepository(database),
              now: () => "2026-06-27T00:00:00.000Z"
            })
          )
        }
      });

      try {
        await Promise.all(workerRegistry.workers.map((worker) => worker.waitUntilReady()));
        const job = await queue.add("observation-validation", {
          workspaceId,
          providerTraceId,
          windowId,
          personId,
          domain: "core",
          schemaVersion: "core_window_output_v1",
          policyVersion: "validation_policy_v1",
          correlationId: "req_observation-provider-trace"
        });
        await job.waitUntilFinished(events, 10_000);

        const records = await evidenceRepository.listObservationRecords(workspaceId, personId);
        expect(records).toHaveLength(1);
        expect(records[0]).toMatchObject({
          workspaceId,
          personId,
          evidenceWindowId: windowId,
          domain: "core",
          validationStatus: "validated"
        });

        const indexCount = await database.pool.query<{ count: string }>(
          "select count(*) from person_evidence_index where workspace_id = $1 and person_id = $2",
          [workspaceId, personId]
        );
        expect(indexCount.rows[0]?.count).toBe("1");
      } finally {
        await queue.close();
        await events.close();
        await workerRegistry.close();
      }
    });
  });
});
