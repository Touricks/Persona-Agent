import type { BrandedId, MemoryPatch } from "@persona-agent/contracts";

export function buildMemoryPatchInput(input: {
  workspaceId: BrandedId<"ws">;
  corrections: Array<{ id: string; structuredGuidance: string; status: "active" | "revoked" }>;
}): MemoryPatch {
  return {
    entries: input.corrections
      .filter((correction) => correction.status === "active")
      .map((correction) => ({
        workspaceId: input.workspaceId,
        kind: "correction",
        status: "active",
        content: correction.structuredGuidance,
        sourceRefs: [{ type: "correction_guidance", id: correction.id }],
        confidence: 0.9,
        embeddingText: `correction: ${correction.structuredGuidance}`,
        graphHints: []
      }))
  };
}
