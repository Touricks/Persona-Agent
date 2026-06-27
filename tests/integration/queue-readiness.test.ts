import { describe, expect, it } from "vitest";

import { createQueueReadinessReport } from "../../apps/worker/src/runtime/readiness.js";
import { pingRedis, redisConnectionOptions } from "../../apps/worker/src/runtime/redis.js";
import { createQueueRuntimeRegistry } from "../../apps/worker/src/runtime/queue-registry.js";
import { redisUrl, uniqueQueuePrefix } from "../helpers/queue-runtime.js";

describe("queue readiness", () => {
  it("reports Redis and queue health without secrets", async () => {
    const registry = createQueueRuntimeRegistry({
      connection: redisConnectionOptions(redisUrl()),
      prefix: uniqueQueuePrefix("readiness")
    });
    try {
      const redis = await pingRedis(redisUrl());
      const queue = await registry.getQueueHealth("import-normalization");
      const report = createQueueReadinessReport({
        redis: { ...redis, redisUrl: "redis://:secret@localhost:6380/0" },
        queues: [queue],
        workers: [],
        queueEvents: [],
        outboxPublisher: { registered: true, running: false },
        checkedAt: "2026-06-27T00:00:00.000Z"
      });

      expect(report.dependencies.redis.ok).toBe(true);
      expect(JSON.stringify(report)).not.toContain("secret");
    } finally {
      await registry.close();
    }
  });
});
