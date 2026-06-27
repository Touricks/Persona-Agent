import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { sourceImportResponseSchema } from "@persona-agent/contracts";
import { createApp } from "../../apps/api/src/app.js";
import { v8FixturePaths } from "../helpers/v8.js";

describe("Source import API contract", () => {
  it("imports Feishu text into canonical timeline and import quality response", async () => {
    const app = createApp();

    const response = await app.request("/api/workspaces/ws_test/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        importFormat: "feishu_txt",
        filename: "feishu-reference.txt",
        rawText: readFileSync(v8FixturePaths.feishuReference, "utf8")
      })
    });

    expect(response.status).toBe(200);
    const body = sourceImportResponseSchema.parse(await response.json());
    expect(body.data.sourceDocument).toMatchObject({
      workspaceId: "ws_test",
      importFormat: "feishu_txt",
      parseStatus: "warning",
      mergeStatus: "staged"
    });
    expect(body.data.timelineMessages).toHaveLength(6);
    expect(body.data.importQuality).toMatchObject({
      messageCount: 6,
      speakerCount: 2,
      unresolvedReplyCount: 6
    });
    expect(body.data.speakerBindings).toHaveLength(2);
  });
});
