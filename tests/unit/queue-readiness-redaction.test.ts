import { describe, expect, it } from "vitest";

import {
  createQueueReadinessReport,
  redactRedisUrl
} from "../../apps/worker/src/runtime/readiness.js";

describe("queue readiness redaction", () => {
  it("redacts Redis URLs from dependency reports", () => {
    expect(redactRedisUrl("redis://:secret-password@localhost:6380/2")).toBe("redis://localhost:6380/2");
  });

  it("does not expose Redis URLs or credentials in readiness payloads", () => {
    const report = createQueueReadinessReport({
      redis: {
        ok: false,
        recoverability: "retry",
        errorCode: "dependency_unavailable",
        redisUrl: "redis://:secret-password@localhost:6380/2"
      },
      queues: [],
      workers: [],
      queueEvents: [],
      outboxPublisher: { registered: false, running: false },
      checkedAt: "2026-06-27T00:00:00.000Z"
    });

    expect(report.ok).toBe(false);
    expect(JSON.stringify(report)).not.toContain("secret-password");
    expect(JSON.stringify(report)).not.toContain("redis://:secret-password");
    expect(JSON.stringify(report)).toContain("redis://localhost:6380/2");
  });
});
