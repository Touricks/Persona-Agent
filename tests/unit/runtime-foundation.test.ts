import { Hono } from "hono";
import { z } from "zod";
import { describe, expect, test } from "vitest";

import { parseJson } from "../../apps/api/src/middleware/validation.js";
import { listRegisteredQueues } from "../../apps/worker/src/queues.js";

describe("runtime foundation", () => {
  test("worker queue registry exposes the P0 durable job queues", () => {
    expect(listRegisteredQueues()).toEqual([
      "timeline-normalization",
      "attitude-card-extraction",
      "transfer-answer-generation",
      "memory-document-write"
    ]);
  });

  test("API validation uses the shared recoverable error contract", async () => {
    const app = new Hono();
    app.post("/payload", async (c) => {
      const parsed = await parseJson(c, z.object({ displayName: z.string().min(1) }));
      if (!parsed.ok) {
        return parsed.response;
      }
      return c.json(parsed.data);
    });

    const response = await app.request("/payload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "invalid_request",
        recoverability: "revise_input"
      }
    });
  });
});
