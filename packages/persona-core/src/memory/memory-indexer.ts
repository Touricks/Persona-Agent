import type { BrandedId, MemoryEntry } from "@persona-agent/contracts";

export interface MemoryIndexer {
  mode: "noop";
  upsert(entries: MemoryEntry[]): Promise<{ indexed: number; mode: "noop" }>;
}

export class NoopMemoryIndexer implements MemoryIndexer {
  readonly mode = "noop" as const;

  async upsert(entries: MemoryEntry[]): Promise<{ indexed: number; mode: "noop" }> {
    return { indexed: entries.length, mode: this.mode };
  }
}

export class MemoryRetriever {
  constructor(private readonly entries: MemoryEntry[] = []) {}

  activeEntries(workspaceId: BrandedId<"ws">): MemoryEntry[] {
    return this.entries.filter((entry) => entry.workspaceId === workspaceId && entry.status === "active");
  }
}
