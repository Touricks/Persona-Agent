import type { BrandedId, MemoryEntry, MemoryPatch, MemoryPatchApplication } from "@persona-agent/contracts";
import { createId, memoryPatchSchema } from "@persona-agent/contracts";

export function applyMemoryPatch(input: {
  workspaceId: BrandedId<"ws">;
  patch: MemoryPatch;
}): { entries: MemoryEntry[]; application: MemoryPatchApplication } {
  const parsed = memoryPatchSchema.safeParse(input.patch);
  const now = new Date().toISOString();
  if (!parsed.success) {
    return {
      entries: [],
      application: {
        id: createId("mempatch"),
        workspaceId: input.workspaceId,
        status: "invalid",
        reason: parsed.error.message,
        createdEntryIds: [],
        createdAt: now
      }
    };
  }

  const entries = parsed.data.entries.map((entry) => ({
    ...entry,
    id: createId("mem"),
    createdAt: now,
    updatedAt: now
  }));
  return {
    entries,
    application: {
      id: createId("mempatch"),
      workspaceId: input.workspaceId,
      status: "valid",
      reason: null,
      createdEntryIds: entries.map((entry) => entry.id),
      createdAt: now
    }
  };
}
