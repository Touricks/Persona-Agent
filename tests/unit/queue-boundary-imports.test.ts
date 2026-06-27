import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const allowedBullMqImportFiles = new Set([
  "apps/api/src/tasks/bullmq-task-client.ts",
  "apps/worker/src/runtime/queue-registry.ts",
  "apps/worker/src/runtime/worker-registry.ts",
  "apps/worker/src/runtime/queue-events.ts",
  "apps/worker/src/runtime/job-wrapper.ts",
  "apps/worker/src/runtime/redis.ts"
]);

describe("queue runtime import boundaries", () => {
  it("keeps BullMQ classes inside queue runtime and typed task client files", () => {
    const offenders = ["apps/api/src", "apps/worker/src", "apps/web/app", "apps/web/src"].flatMap(listTypeScriptFiles)
      .filter((file) => readFileSync(file, "utf8").includes("from \"bullmq\""))
      .map((file) => relative(process.cwd(), file))
      .filter((file) => !allowedBullMqImportFiles.has(file));

    expect(offenders).toEqual([]);
  });
});

function listTypeScriptFiles(root: string): string[] {
  return readdirSync(root).flatMap((entry) => {
    if (entry === "node_modules" || entry.startsWith(".")) {
      return [];
    }
    const path = join(root, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      return listTypeScriptFiles(path);
    }
    return path.endsWith(".ts") || path.endsWith(".tsx") ? [path] : [];
  });
}
