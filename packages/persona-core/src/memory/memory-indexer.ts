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

  relevantEntries(input: {
    workspaceId: BrandedId<"ws">;
    questionText: string;
    dimensionHints?: string[];
  }): MemoryEntry[] {
    const terms = tokenize(input.questionText);
    const dimensionHints = input.dimensionHints ?? [];
    return this.activeEntries(input.workspaceId)
      .map((entry) => ({
        entry,
        score:
          scoreText(entry.embeddingText, terms) +
          scoreText(entry.content, terms) +
          dimensionHints.filter((hint) => entry.graphHints.includes(hint)).length * 3
      }))
      .filter((item) => item.score > 0 || dimensionHints.length === 0)
      .sort((left, right) => right.score - left.score)
      .map((item) => item.entry);
  }
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fff_]+/u)
    .map((term) => term.trim())
    .filter((term) => term.length >= 2);
}

function scoreText(text: string, terms: string[]): number {
  const lower = text.toLowerCase();
  return terms.filter((term) => lower.includes(term)).length;
}
