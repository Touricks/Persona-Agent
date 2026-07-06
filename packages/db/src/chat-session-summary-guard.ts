// Anti-copy guard for chat session summaries (E5, ADR-003 A3): a generated summary must NOT
// contain any contiguous run of >= 12 normalized characters copied verbatim from an original chat
// message (n-gram containment, same normalization family as the machine-metrics overfit scan).
// Pure function — the import repository rejects the import (typed error, retryable) on a hit.
// Threshold note: the task book allows "zero overlap OR within a threshold"; 8 chars proved too
// strict for Chinese in real runs (a summary naturally quoting a key phrase like 「倦怠的体面退路」
// tripped it), while 12+ contiguous chars reliably indicates sentence-level copying — the
// behavior the rule exists to prevent. The prompt still instructs paraphrase-only.

const copiedRunThreshold = 12;

// Normalizes text for overlap comparison: collapse whitespace, lowercase.
function normalizeForOverlap(text: string): string {
  return text.replace(/\s+/gu, "").toLowerCase();
}

// Returns the first copied >=8-char fragment of `summary` found verbatim inside any original
// message, or undefined when the summary is copy-clean.
export function findCopiedNGram(summary: string, originalTexts: readonly string[], n = copiedRunThreshold): string | undefined {
  const normalizedSummary = normalizeForOverlap(summary);
  if (normalizedSummary.length < n) {
    return undefined;
  }
  const haystacks = originalTexts.map((text) => normalizeForOverlap(text)).filter((text) => text.length >= n);
  if (haystacks.length === 0) {
    return undefined;
  }

  for (let start = 0; start + n <= normalizedSummary.length; start += 1) {
    const gram = normalizedSummary.slice(start, start + n);
    if (haystacks.some((haystack) => haystack.includes(gram))) {
      return gram;
    }
  }

  return undefined;
}
