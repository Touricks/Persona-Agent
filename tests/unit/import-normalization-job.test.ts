import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { normalizeImportJobInput } from "../../apps/worker/src/jobs/import-normalization.js";
import { v8FixturePaths } from "../helpers/v8.js";

describe("import normalization job", () => {
  it("normalizes source text using the public v8 job payload contract", () => {
    const result = normalizeImportJobInput({
      payload: {
        workspaceId: "ws_test",
        sourceDocumentId: "src_test",
        importFormat: "feishu_txt",
        parserPolicyVersion: "feishu-parser-v1"
      },
      rawText: readFileSync(v8FixturePaths.feishuReference, "utf8"),
      filename: "feishu-reference.txt",
      createdAt: "2026-06-27T00:00:00.000Z"
    });

    expect(result.sourceDocument).toMatchObject({
      workspaceId: "ws_test",
      importFormat: "feishu_txt",
      parseStatus: "warning"
    });
    expect(result.timelineMessages).toHaveLength(6);
  });
});
