import { describe, expect, it } from "vitest";

import { applyMemoryPatch, buildMemoryPatchInput, renderMemoryDocument } from "@persona-agent/persona-core";

describe("memory patch validation", () => {
  it("builds source-linked correction memory entries and renders a document", () => {
    const patch = buildMemoryPatchInput({
      workspaceId: "ws_1",
      corrections: [
        {
          id: "corr_1",
          structuredGuidance: "State uncertainty explicitly and cite answer boundaries.",
          status: "active"
        }
      ]
    });
    const applied = applyMemoryPatch({ workspaceId: "ws_1", patch });

    expect(applied.entries).toHaveLength(1);
    expect(applied.application.status).toBe("valid");
    expect(renderMemoryDocument(applied.entries)).toContain("State uncertainty");
  });
});
