import { describe, expect, it } from "vitest";

import { memoryDocumentResponseSchema, memoryEntrySchema, memoryPatchSchema } from "@persona-agent/contracts";

const now = "2026-06-20T10:00:00.000Z";

describe("memory document contracts", () => {
  it("requires source-linked memory entries and declares noop indexer mode", () => {
    const entry = memoryEntrySchema.parse({
      id: "mem_1",
      workspaceId: "ws_1",
      kind: "correction",
      status: "active",
      content: "State uncertainty explicitly and cite answer boundaries.",
      sourceRefs: [{ type: "correction_guidance", id: "corr_1" }],
      confidence: 0.9,
      embeddingText: "correction: state uncertainty",
      graphHints: [],
      createdAt: now,
      updatedAt: now
    });
    expect(() => memoryPatchSchema.parse({ entries: [{ ...entry, sourceRefs: [] }] })).toThrow();
    expect(
      memoryDocumentResponseSchema.parse({
        workflowStatus: "memory_ready",
        document: {
          id: "memdoc_1",
          workspaceId: "ws_1",
          currentVersionId: "memver_1",
          status: "active",
          createdAt: now,
          updatedAt: now
        },
        version: {
          id: "memver_1",
          workspaceId: "ws_1",
          memoryDocumentId: "memdoc_1",
          renderedMarkdown: "# Memory Document\n\n- State uncertainty.",
          entryIds: ["mem_1"],
          createdAt: now
        },
        entries: [entry],
        indexerMode: "noop"
      }).indexerMode
    ).toBe("noop");
  });
});
