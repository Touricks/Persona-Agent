import { readFileSync } from "node:fs";

import { Queue } from "bullmq";
import { describe, expect, it } from "vitest";

import { createPostgresImportRepository, type DatabaseRuntime } from "@persona-agent/db";
import {
  createImportNormalizationHandler,
  createImportNormalizationRepositoryDependencies
} from "../../apps/worker/src/jobs/import-normalization.js";
import { redisConnectionOptions } from "../../apps/worker/src/runtime/redis.js";
import { createWorkerRuntimeRegistry } from "../../apps/worker/src/runtime/worker-registry.js";
import {
  createQueueEvents,
  redisUrl,
  uniqueQueuePrefix,
  uniqueWorkspaceId,
  withMigratedDatabase
} from "../helpers/queue-runtime.js";
import { v8FixturePaths } from "../helpers/v8.js";

describe("import-normalization idempotency", () => {
  it("does not duplicate timeline rows when duplicate jobs are delivered", async () => {
    await withMigratedDatabase(async (database) => {
      const prefix = uniqueQueuePrefix("import-dupe");
      const importRepository = createPostgresImportRepository(database);
      const workspaceId = uniqueWorkspaceId("import-dupe");
      const sourceDocumentId = `src_${workspaceId.slice(3)}`;
      const rawText = readFileSync(v8FixturePaths.feishuReference, "utf8");

      await seedSourceDocument(database, workspaceId, sourceDocumentId, rawText);

      const handler = createImportNormalizationHandler(
        createImportNormalizationRepositoryDependencies({
          importRepository,
          now: () => "2026-06-27T00:00:00.000Z"
        })
      );
      const connection = redisConnectionOptions(redisUrl());
      const workerRegistry = createWorkerRuntimeRegistry({
        connection,
        prefix,
        queueNames: ["import-normalization"],
        handlers: { "import-normalization": async (payload) => handler(payload) }
      });
      const events = await createQueueEvents("import-normalization", prefix);
      const queue = new Queue("import-normalization", { connection, prefix });
      try {
        await Promise.all(workerRegistry.workers.map((worker) => worker.waitUntilReady()));
        const payload = {
          workspaceId,
          sourceDocumentId,
          importFormat: "feishu_txt" as const,
          parserPolicyVersion: "parser-v1"
        };
        const first = await queue.add("import-normalization", payload, { jobId: `dupe-1-${sourceDocumentId}` });
        const second = await queue.add("import-normalization", payload, { jobId: `dupe-2-${sourceDocumentId}` });

        await first.waitUntilFinished(events, 10_000);
        await second.waitUntilFinished(events, 10_000);

        await expect(importRepository.listTimelineMessages(workspaceId, sourceDocumentId)).resolves.toHaveLength(6);
      } finally {
        await queue.close();
        await events.close();
        await workerRegistry.close();
      }
    });
  });
});

async function seedSourceDocument(
  database: DatabaseRuntime,
  workspaceId: string,
  sourceDocumentId: string,
  rawText: string
): Promise<void> {
  await database.pool.query(
    `
      insert into workspaces (id, name, created_at, updated_at)
      values ($1, $1, $2, $2)
      on conflict (id) do nothing
    `,
    [workspaceId, new Date("2026-06-27T00:00:00.000Z")]
  );
  await database.pool.query(
    `
      insert into source_documents (
        id, workspace_id, filename, import_format, raw_text, raw_text_hash, created_at,
        language, parse_status, merge_status, merged_commit_id
      )
      values ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', 'staged', null)
      on conflict (id) do nothing
    `,
    [
      sourceDocumentId,
      workspaceId,
      "feishu-reference.txt",
      "feishu_txt",
      rawText,
      "sha256:test",
      new Date("2026-06-27T00:00:00.000Z"),
      null
    ]
  );
}
