import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

const runtimeFiles = [
  "apps/api/src/app.ts",
  "apps/api/src/modules/transfer-answers/service.ts",
  "apps/worker/src/jobs/generate-transfer-answer.ts",
  "apps/web/app/workspaces/[workspaceId]/page.tsx"
];

describe("runtime provider boundary", () => {
  it("does not import test-only mock providers in production or demo runtime files", async () => {
    const sources = await Promise.all(runtimeFiles.map((file) => readFile(file, "utf8")));

    expect(sources.join("\n")).not.toMatch(/test-llm-provider|mockLlmProvider|createTestLlmProvider/i);
  });
});
