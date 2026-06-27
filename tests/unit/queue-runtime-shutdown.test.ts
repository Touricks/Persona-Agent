import { describe, expect, it } from "vitest";

import { shutdownQueueRuntime } from "../../apps/worker/src/runtime/shutdown.js";

describe("queue runtime shutdown", () => {
  it("closes workers, events, queues, Redis connections, and DB in order", async () => {
    const order: string[] = [];
    const report = await shutdownQueueRuntime({
      workers: closable("workers", order),
      queueEvents: closable("events", order),
      queues: closable("queues", order),
      redisConnections: [closable("redis", order)],
      db: closable("db", order),
      startedAt: Date.now()
    });

    expect(order).toEqual(["workers", "events", "queues", "redis", "db"]);
    expect(report).toMatchObject({
      workersClosed: true,
      queueEventsClosed: true,
      queuesClosed: true,
      redisConnectionsClosed: true,
      dbClosed: true,
      forced: false
    });
  });
});

function closable(name: string, order: string[]) {
  return {
    async close() {
      order.push(name);
    }
  };
}
