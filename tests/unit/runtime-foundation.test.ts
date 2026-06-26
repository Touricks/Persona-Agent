import { describe, expect, it } from "vitest";

import { createId, jobQueueNames } from "@persona-agent/contracts";
import { getRestartContext } from "../../apps/api/src/app.js";
import { listRegisteredQueues } from "../../apps/worker/src/queues.js";

describe("v8 runtime foundation", () => {
  it("exposes the v8 restart context", () => {
    expect(getRestartContext()).toMatchObject({
      status: "v8-phase-0",
      currentPrd: "PRD.md",
      activeSpec: null,
      nextSpec: "specs/003-evidence-grounded-persona-memory"
    });
  });

  it("keeps worker queues aligned with contract queues", () => {
    expect(listRegisteredQueues()).toEqual([...jobQueueNames]);
  });

  it("creates prefixed request ids", () => {
    expect(createId("req")).toMatch(/^req_[A-Za-z0-9-]+$/);
  });
});
