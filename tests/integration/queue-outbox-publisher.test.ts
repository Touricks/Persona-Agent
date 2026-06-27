import { describe, expect, it } from "vitest";

import { createPostgresQueueOutboxRepository } from "@persona-agent/db";
import { createOutboxPublisher } from "../../apps/worker/src/runtime/outbox-publisher.js";
import { createQueueRuntimeRegistry } from "../../apps/worker/src/runtime/queue-registry.js";
import { redisConnectionOptions } from "../../apps/worker/src/runtime/redis.js";
import { redisUrl, uniqueQueuePrefix, uniqueWorkspaceId, withMigratedDatabase } from "../helpers/queue-runtime.js";

describe("queue outbox publisher", () => {
  it("publishes a pending outbox row to BullMQ and marks it sent", async () => {
    await withMigratedDatabase(async (database) => {
      const prefix = uniqueQueuePrefix("outbox-publish");
      const repository = createPostgresQueueOutboxRepository(database);
      const registry = createQueueRuntimeRegistry({ connection: redisConnectionOptions(redisUrl()), prefix });
      try {
        const workspaceId = uniqueWorkspaceId("outbox-publish");
        const sourceDocumentId = `src_${workspaceId.slice(3)}`;
        const now = new Date("2026-06-27T00:00:00.000Z");
        const outbox = await repository.createOutboxEntry({
          id: `outbox_${sourceDocumentId}_import_normalization_v1`,
          workspaceId,
          sourceDocumentId,
          queueName: "import-normalization",
          jobId: `import:${sourceDocumentId}:parser-v1`,
          payload: {
            workspaceId,
            sourceDocumentId,
            importFormat: "jsonl",
            parserPolicyVersion: "parser-v1"
          },
          status: "pending",
          attempts: 0,
          createdAt: now,
          updatedAt: now
        });

        const publisher = createOutboxPublisher({
          repository,
          queueRegistry: registry,
          now: () => new Date("2026-06-27T00:01:00.000Z")
        });
        const result = await publisher.publishOne(outbox.id);

        expect(result).toMatchObject({
          outboxId: outbox.id,
          queueName: "import-normalization",
          jobId: outbox.jobId,
          status: "sent",
          published: true
        });
        await expect(repository.getOutboxEntry(outbox.id)).resolves.toMatchObject({
          status: "sent",
          attempts: 1
        });
        await expect(registry.getQueue("import-normalization").getJob(outbox.jobId)).resolves.toMatchObject({
          id: outbox.jobId,
          name: "import-normalization"
        });
      } finally {
        await registry.close();
      }
    });
  });
});
