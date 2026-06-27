import { describe, expect, it } from "vitest";

import { createQueueJobProcessor } from "../../apps/worker/src/runtime/job-wrapper.js";

describe("queue worker payload boundary", () => {
  it("validates payload before handler side effects", async () => {
    let called = false;
    const processor = createQueueJobProcessor("import-normalization", async () => {
      called = true;
    });

    await expect(processor({ data: { workspaceId: "ws_worker" } } as never)).rejects.toThrow();
    expect(called).toBe(false);
  });
});
