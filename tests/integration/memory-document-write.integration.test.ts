import { describe, expect, it } from "vitest";

import { InMemoryCorrectionGuidanceRepository, InMemoryMemoryRepository } from "@persona-agent/db";

import { runWriteMemoryDocumentJob } from "../../apps/worker/src/jobs/write-memory-document.js";

describe("memory document write worker", () => {
  it("creates a rendered source-linked memory document with noop indexing", async () => {
    const corrections = new InMemoryCorrectionGuidanceRepository();
    await corrections.createFeedbackWithGuidance(
      "ws_1",
      "ans_1",
      {
        feedbackType: "incorrect_or_incomplete",
        userDetails: "Too certain",
        answerContextSnapshot: {
          summary: "Prepare with evidence.",
          answerMode: "bounded",
          boundaries: ["Evidence supports style only."],
          usedCardIds: ["card_1"],
          citedEvidenceSpanIds: ["ev_1"]
        }
      },
      {
        correctionKind: "too_certain",
        structuredGuidance: "State uncertainty explicitly and cite answer boundaries."
      }
    );
    const memory = new InMemoryMemoryRepository();
    const result = await runWriteMemoryDocumentJob(
      {
        jobId: "job_1",
        workspaceId: "ws_1",
        trigger: "feedback_submitted",
        sourceRecordRefs: [{ type: "correction_guidance", id: "corr_1" }]
      },
      { corrections, memory }
    );

    expect(result.status).toBe("memory_ready");
    const current = await memory.getCurrent("ws_1");
    expect(current.entries[0]!.sourceRefs[0]!.type).toBe("correction_guidance");
    expect(current.version?.renderedMarkdown).toContain("State uncertainty");
  });
});
