import { describe, expect, it } from "vitest";

import { createBullMqTaskClient } from "../../apps/api/src/tasks/bullmq-task-client.js";
import { redisUrl } from "../helpers/queue-runtime.js";

describe("API task client validation", () => {
  it("rejects invalid producer payloads before enqueue side effects", async () => {
    const client = createBullMqTaskClient({ redisUrl: redisUrl() });
    try {
      await expect(
        client.enqueueImportNormalization({
          workspaceId: "ws_task-client",
          sourceDocumentId: "src_task-client",
          importFormat: "jsonl"
        } as never)
      ).rejects.toThrow();
    } finally {
      await client.close();
    }
  });
});
