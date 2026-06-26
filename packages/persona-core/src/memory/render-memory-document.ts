import type { MemoryEntry, PersonalitySignalInput } from "@persona-agent/contracts";

import { renderPersonalitySignals } from "./personality-memory-extraction.js";

export function renderMemoryDocument(
  entries: MemoryEntry[],
  options: { personalitySignals?: PersonalitySignalInput[] } = {}
): string {
  const activeEntries = entries.filter((entry) => entry.status === "active");
  return [
    "# Memory Document",
    "",
    ...(options.personalitySignals ? [renderPersonalitySignals(options.personalitySignals), ""] : []),
    "## Active Memory Entries",
    "",
    ...activeEntries.map((entry) => `- (${entry.kind}) ${entry.content}`)
  ].join("\n");
}
