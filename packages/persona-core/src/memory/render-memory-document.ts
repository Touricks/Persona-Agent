import type { MemoryEntry } from "@persona-agent/contracts";

export function renderMemoryDocument(entries: MemoryEntry[]): string {
  const activeEntries = entries.filter((entry) => entry.status === "active");
  return ["# Memory Document", "", ...activeEntries.map((entry) => `- (${entry.kind}) ${entry.content}`)].join("\n");
}
