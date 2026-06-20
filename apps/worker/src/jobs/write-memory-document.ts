import type { CorrectionGuidanceRepository, MemoryRepository } from "@persona-agent/db";
import { writeMemoryDocumentJobPayloadSchema } from "@persona-agent/contracts";
import {
  NoopMemoryIndexer,
  applyMemoryPatch,
  buildMemoryPatchInput,
  renderMemoryDocument
} from "@persona-agent/persona-core";

export async function runWriteMemoryDocumentJob(
  payload: unknown,
  dependencies: {
    corrections: CorrectionGuidanceRepository;
    memory: MemoryRepository;
    indexer?: NoopMemoryIndexer;
  }
) {
  const parsed = writeMemoryDocumentJobPayloadSchema.parse(payload);
  const corrections = await dependencies.corrections.listActive(parsed.workspaceId);
  const patch = buildMemoryPatchInput({
    workspaceId: parsed.workspaceId,
    corrections
  });
  const applied = applyMemoryPatch({ workspaceId: parsed.workspaceId, patch });
  const saved = await dependencies.memory.saveVersion(parsed.workspaceId, applied.entries, renderMemoryDocument(applied.entries));
  const indexer = dependencies.indexer ?? new NoopMemoryIndexer();
  await indexer.upsert(saved.entries);

  return {
    workspaceId: parsed.workspaceId,
    status: "memory_ready",
    memoryDocumentId: saved.document.id,
    memoryDocumentVersionId: saved.version.id,
    activeEntryIds: saved.entries.map((entry) => entry.id),
    revokedEntryIds: []
  };
}
