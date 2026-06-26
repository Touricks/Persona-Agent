import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createId, jobQueueNames } from "@persona-agent/contracts";
import { getRestartContext } from "../../apps/api/src/app.js";
import { findDotEnvLocal } from "../../apps/api/src/env.js";
import { listRegisteredQueues } from "../../apps/worker/src/queues.js";

describe("v8 runtime foundation", () => {
  it("exposes the v8 restart context", () => {
    const context = getRestartContext();

    expect(context).toMatchObject({
      status: "v8-phase-0",
      product: "Persona Agent"
    });
    expect(JSON.stringify(context)).not.toMatch(/d[o]cs\//);
    expect(JSON.stringify(context)).not.toMatch(/s[p]ecs\//);
  });

  it("keeps worker queues aligned with contract queues", () => {
    expect(listRegisteredQueues()).toEqual([...jobQueueNames]);
  });

  it("creates prefixed request ids", () => {
    expect(createId("req")).toMatch(/^req_[A-Za-z0-9-]+$/);
  });

  it("finds root .env.local from nested app directories", () => {
    const rootDir = mkdtempSync(join(tmpdir(), "persona-agent-env-"));
    const apiDir = join(rootDir, "apps", "api");

    try {
      mkdirSync(apiDir, { recursive: true });
      writeFileSync(join(rootDir, ".env.local"), "API_PORT=8787\n");

      expect(findDotEnvLocal(apiDir)).toBe(join(rootDir, ".env.local"));
    } finally {
      rmSync(rootDir, { force: true, recursive: true });
    }
  });
});
