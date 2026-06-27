import { describe, expect, it } from "vitest";

import { createPostgresQueueOutboxRepository } from "@persona-agent/db";
import { uniqueWorkspaceId, withMigratedDatabase } from "../helpers/queue-runtime.js";

describe("queue outbox race handling", () => {
  it("allows only one publisher to claim a pending row", async () => {
    await withMigratedDatabase(async (database) => {
      const repository = createPostgresQueueOutboxRepository(database);
      const workspaceId = uniqueWorkspaceId("outbox-race");
      const sourceDocumentId = `src_${workspaceId.slice(3)}`;
      const now = new Date("2026-06-27T00:00:00.000Z");
      const outbox = await repository.createOutboxEntry({
        id: `outbox_${sourceDocumentId}_import_normalization_v1`,
        workspaceId,
        sourceDocumentId,
        queueName: "import-normalization",
        jobId: `import:${sourceDocumentId}:parser-v1`,
        payload: { workspaceId, sourceDocumentId, importFormat: "jsonl", parserPolicyVersion: "parser-v1" },
        status: "pending",
        attempts: 0,
        createdAt: now,
        updatedAt: now
      });

      const [first, second] = await Promise.all([
        repository.markOutboxPublishing(outbox.id, "pending"),
        repository.markOutboxPublishing(outbox.id, "pending")
      ]);

      expect([first, second].filter(Boolean)).toHaveLength(1);
    });
  });
});
