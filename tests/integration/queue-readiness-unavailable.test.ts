import { describe, expect, it } from "vitest";

import { createQueueReadinessReport } from "../../apps/worker/src/runtime/readiness.js";
import { pingRedis } from "../../apps/worker/src/runtime/redis.js";

describe("queue readiness unavailable", () => {
  it("reports Redis unavailable without leaking the original URL", async () => {
    const redis = await pingRedis("redis://:secret@127.0.0.1:1/0");
    const report = createQueueReadinessReport({
      redis: { ...redis, redisUrl: "redis://:secret@127.0.0.1:1/0" },
      queues: [],
      workers: [],
      queueEvents: [],
      outboxPublisher: { registered: false, running: false },
      checkedAt: "2026-06-27T00:00:00.000Z"
    });

    expect(report.ok).toBe(false);
    expect(JSON.stringify(report)).not.toContain("secret");
    expect(report.dependencies.redis.errorCode).toBe("dependency_unavailable");
  });
});
