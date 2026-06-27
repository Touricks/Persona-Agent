import { Queue, Worker } from "bullmq";
import { describe, expect, it } from "vitest";

import { createQueueJobProcessor } from "../../apps/worker/src/runtime/job-wrapper.js";
import { QueueRuntimeError } from "../../apps/worker/src/runtime/retry-classification.js";
import { redisConnectionOptions } from "../../apps/worker/src/runtime/redis.js";
import { createQueueEvents, redisUrl, uniqueQueuePrefix } from "../helpers/queue-runtime.js";

describe("queue retry behavior", () => {
  it("retries dependency-unavailable errors and then completes", async () => {
    const prefix = uniqueQueuePrefix("retry");
    const connection = redisConnectionOptions(redisUrl());
    const queue = new Queue("import-normalization", { connection, prefix });
    const events = await createQueueEvents("import-normalization", prefix);
    let calls = 0;
    const worker = new Worker(
      "import-normalization",
      createQueueJobProcessor("import-normalization", async () => {
        calls += 1;
        if (calls === 1) {
          throw new QueueRuntimeError({
            code: "dependency_unavailable",
            message: "Postgres unavailable.",
            recoverability: "retry"
          });
        }
      }),
      { connection, prefix }
    );
    try {
      await worker.waitUntilReady();
      const job = await queue.add(
        "import-normalization",
        {
          workspaceId: "ws_retry",
          sourceDocumentId: "src_retry",
          importFormat: "jsonl",
          parserPolicyVersion: "parser-v1"
        },
        { jobId: `retry-import-job-${Date.now()}`, attempts: 2, backoff: { type: "fixed", delay: 10 } }
      );

      await job.waitUntilFinished(events, 10_000);
      expect(calls).toBe(2);
    } finally {
      await worker.close();
      await events.close();
      await queue.close();
    }
  });
});
