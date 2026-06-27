import { describe, expect, it } from "vitest";

import { createBullMqTaskClient } from "../../apps/api/src/tasks/bullmq-task-client.js";
import { redisUrl, uniqueQueuePrefix } from "../helpers/queue-runtime.js";

describe("API task client", () => {
  it("enqueues one real BullMQ import-normalization job with the expected job id", async () => {
    const client = createBullMqTaskClient({ redisUrl: redisUrl(), prefix: uniqueQueuePrefix("api-task-client") });
    try {
      const result = await client.enqueueImportNormalization({
        workspaceId: "ws_task-client",
        sourceDocumentId: "src_task-client",
        importFormat: "jsonl",
        parserPolicyVersion: "parser-v1"
      });

      expect(result).toMatchObject({
        queueName: "import-normalization",
        jobId: "import:src_task-client:parser-v1",
        enqueued: true,
        dependencyStatus: "ready"
      });
      await expect(client.getQueue("import-normalization").getJob(result.jobId)).resolves.toMatchObject({
        id: result.jobId
      });
    } finally {
      await client.close();
    }
  });
});
