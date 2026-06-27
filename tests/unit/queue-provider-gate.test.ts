import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

describe("queue provider gate", () => {
  it("documents that provider health is conditional for non-provider queue runtime work", () => {
    const quickstart = readFileSync("specs/002-bullmq-queue-runtime/quickstart.md", "utf8");

    expect(quickstart).toContain("Provider variables are required only if provider-backed job code is touched.");
    expect(quickstart).toContain("Provider health is checked only if provider-backed job code will be touched.");
  });
});
