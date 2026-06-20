import type {
  BrandedId,
  MemoryDocument,
  MemoryDocumentVersion,
  MemoryEntry
} from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";

export interface MemoryRepository {
  saveVersion(workspaceId: BrandedId<"ws">, entries: MemoryEntry[], renderedMarkdown: string): Promise<{
    document: MemoryDocument;
    version: MemoryDocumentVersion;
    entries: MemoryEntry[];
  }>;
  getCurrent(workspaceId: BrandedId<"ws">): Promise<{
    document: MemoryDocument;
    version: MemoryDocumentVersion | null;
    entries: MemoryEntry[];
  }>;
  listActiveEntries(workspaceId: BrandedId<"ws">): Promise<MemoryEntry[]>;
}

export class InMemoryMemoryRepository implements MemoryRepository {
  private readonly documents = new Map<BrandedId<"ws">, MemoryDocument>();
  private readonly versions = new Map<BrandedId<"ws">, MemoryDocumentVersion>();
  private readonly entries = new Map<BrandedId<"ws">, MemoryEntry[]>();

  async saveVersion(workspaceId: BrandedId<"ws">, entries: MemoryEntry[], renderedMarkdown: string) {
    const now = new Date().toISOString();
    const documentId = this.documents.get(workspaceId)?.id ?? createId("memdoc");
    const version: MemoryDocumentVersion = {
      id: createId("memver"),
      workspaceId,
      memoryDocumentId: documentId,
      renderedMarkdown,
      entryIds: entries.map((entry) => entry.id),
      createdAt: now
    };
    const document: MemoryDocument = {
      id: documentId,
      workspaceId,
      currentVersionId: version.id,
      status: "active",
      createdAt: this.documents.get(workspaceId)?.createdAt ?? now,
      updatedAt: now
    };
    this.documents.set(workspaceId, document);
    this.versions.set(workspaceId, version);
    this.entries.set(workspaceId, entries);
    return { document, version, entries };
  }

  async getCurrent(workspaceId: BrandedId<"ws">) {
    const now = new Date().toISOString();
    const document =
      this.documents.get(workspaceId) ??
      ({
        id: createId("memdoc"),
        workspaceId,
        currentVersionId: null,
        status: "active",
        createdAt: now,
        updatedAt: now
      } satisfies MemoryDocument);
    return {
      document,
      version: this.versions.get(workspaceId) ?? null,
      entries: this.entries.get(workspaceId) ?? []
    };
  }

  async listActiveEntries(workspaceId: BrandedId<"ws">): Promise<MemoryEntry[]> {
    return (this.entries.get(workspaceId) ?? []).filter((entry) => entry.status === "active");
  }
}
