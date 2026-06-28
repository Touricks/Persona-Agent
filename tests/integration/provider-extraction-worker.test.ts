import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

import { Queue } from "bullmq";
import { afterEach, describe, expect, it } from "vitest";

import {
  createPostgresEvidenceRepository,
  createPostgresImportRepository
} from "@persona-agent/db";
import { createLocalTraceWriter, readLocalTraceConfig } from "@persona-agent/local-trace";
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

const testRoots: string[] = [];

describe("provider extraction worker", () => {
  afterEach(async () => {
    await Promise.all(testRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
  });

  it("consumes a real BullMQ provider extraction job and persists ProviderTrace", async () => {
    await withMigratedDatabase(async (database) => {
      const localTraceDirectory = await makeTmpWorkspace("provider-worker-trace");
      const localTraceWriter = await createLocalTraceWriter(
        readLocalTraceConfig({
          PERSONA_LOCAL_TRACE_ENABLED: "true",
          PERSONA_LOCAL_WORKSPACE_DIR: localTraceDirectory
        })
      );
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
        localTraceWriter,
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
        await localTraceWriter.flush?.();
        const traceFile = resolve(localTraceDirectory, ".persona/trace/model-calls.jsonl");
        expect(existsSync(traceFile)).toBe(true);
        const traceRecord = JSON.parse(readFileSync(traceFile, "utf8").trim());
        expect(traceRecord).toMatchObject({
          workspaceId,
          operation: "window_extraction",
          providerSurfaceId: "window_extraction.core",
          promptTemplateId: "window_extraction_core_v1",
          jsonSchemaId: "core_window_output_v1",
          schemaName: "core_window_output_v1",
          provider: "responses_api",
          model: "endpoint_test",
          requestId: "req_provider",
          providerResponseId: "resp_provider",
          tokenUsage: { totalTokens: 9 },
          latencyMs: 15,
          status: "succeeded"
        });
      } finally {
        await queue.close();
        await events.close();
        await workerRegistry.close();
      }
    });
  });
});

async function makeTmpWorkspace(label: string): Promise<string> {
  const root = resolve(process.cwd(), "tmp", `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(root, { recursive: true });
  testRoots.push(root);
  return root;
}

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
