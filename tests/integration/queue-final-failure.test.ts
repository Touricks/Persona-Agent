import { Queue, Worker } from "bullmq";
import { describe, expect, it } from "vitest";

import { createQueueJobProcessor } from "../../apps/worker/src/runtime/job-wrapper.js";
import { redisConnectionOptions } from "../../apps/worker/src/runtime/redis.js";
import { createQueueEvents, redisUrl, uniqueQueuePrefix } from "../helpers/queue-runtime.js";

describe("queue final failure behavior", () => {
  it("does not retry payload validation failures", async () => {
    const prefix = uniqueQueuePrefix("final");
    const connection = redisConnectionOptions(redisUrl());
    const queue = new Queue("import-normalization", { connection, prefix });
    const events = await createQueueEvents("import-normalization", prefix);
    const worker = new Worker("import-normalization", createQueueJobProcessor("import-normalization", async () => {}), {
      connection,
      prefix
    });
    try {
      await worker.waitUntilReady();
      const job = await queue.add(
        "import-normalization",
        { workspaceId: "ws_final" },
        { jobId: `final-validation-job-${Date.now()}`, attempts: 3, backoff: { type: "fixed", delay: 10 } }
      );

      await expect(job.waitUntilFinished(events, 10_000)).rejects.toThrow();
      const failed = await queue.getJob(job.id ?? "");
      expect(failed?.attemptsMade).toBe(1);
    } finally {
      await worker.close();
      await events.close();
      await queue.close();
    }
  });
});
