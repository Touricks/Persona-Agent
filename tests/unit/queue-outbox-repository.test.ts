import { describe, expect, it } from "vitest";

import { createPostgresQueueOutboxRepository } from "@persona-agent/db";
import { withMigratedDatabase, uniqueWorkspaceId } from "../helpers/queue-runtime.js";

describe("queue outbox repository", () => {
  it("claims and completes outbox state transitions atomically", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresQueueOutboxRepository(database);
      const workspaceId = uniqueWorkspaceId("outbox-repo");
      const sourceDocumentId = `src_${workspaceId.slice(3)}`;
      const now = new Date("2026-06-27T00:00:00.000Z");

      const created = await repository.createOutboxEntry({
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

      expect(created.status).toBe("pending");
      const publishing = await repository.markOutboxPublishing(created.id, "pending");
      expect(publishing).toMatchObject({ status: "publishing", attempts: 1 });
      await expect(repository.markOutboxPublishing(created.id, "pending")).resolves.toBeNull();

      const sentAt = new Date("2026-06-27T00:01:00.000Z");
      const sent = await repository.markOutboxSent(created.id, sentAt);
      expect(sent).toMatchObject({ status: "sent", publishedAt: sentAt });
    });
  });
});
