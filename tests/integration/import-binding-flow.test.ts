import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { canStartExtractionForTimeline, confirmSpeakerBinding, normalizeSourceImport } from "@persona-agent/persona-core";
import { v8FixturePaths } from "../helpers/v8.js";

describe("Import and speaker binding flow", () => {
  it("normalizes Feishu input, reports import quality, and gates extraction on confirmed bindings", () => {
    const importResult = normalizeSourceImport({
      workspaceId: "ws_test",
      importFormat: "feishu_txt",
      filename: "feishu-reference.txt",
      rawText: readFileSync(v8FixturePaths.feishuReference, "utf8"),
      createdAt: "2026-06-27T00:00:00.000Z"
    });

    expect(importResult.sourceDocument).toMatchObject({
      id: expect.stringMatching(/^src_/),
      workspaceId: "ws_test",
      importFormat: "feishu_txt",
      parseStatus: "warning",
      mergeStatus: "staged"
    });
    expect(importResult.timelineMessages).toHaveLength(6);
    expect(importResult.importQuality).toMatchObject({
      messageCount: 6,
      speakerCount: 2,
      warningCount: 6,
      unresolvedReplyCount: 6,
      invalidLineCount: 0
    });
    expect(importResult.speakerBindings).toHaveLength(2);
    expect(canStartExtractionForTimeline({ timeline: importResult.timelineMessages, bindings: importResult.speakerBindings })).toMatchObject({
      ok: false,
      unresolvedSpeakerLabels: ["说话人 1", "说话人 2"]
    });

    const speakerOne = confirmSpeakerBinding({
      workspaceId: "ws_test",
      sourceDocumentId: importResult.sourceDocument.id,
      sourceSpeakerLabel: "说话人 1",
      action: "create_new",
      displayName: "Speaker One",
      confirmedAt: "2026-06-27T00:00:00.000Z"
    });
    const speakerTwo = confirmSpeakerBinding({
      workspaceId: "ws_test",
      sourceDocumentId: importResult.sourceDocument.id,
      sourceSpeakerLabel: "说话人 2",
      action: "ignore",
      confirmedAt: "2026-06-27T00:00:00.000Z"
    });

    expect(
      canStartExtractionForTimeline({
        timeline: importResult.timelineMessages,
        bindings: [speakerOne.binding, speakerTwo.binding]
      })
    ).toMatchObject({ ok: true });
  });
});
