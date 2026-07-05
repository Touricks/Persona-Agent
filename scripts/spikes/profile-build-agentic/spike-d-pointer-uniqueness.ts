// Spike D (B1): deterministic pointer-repair recovery ceiling, measured on real validated evidence quotes.
// Historical rejected candidates persist no pointers (evidence_ref_ids=[] under redaction) and completed
// runs' message text is retention-redacted, so the measurement aligns quotes to content-identical intact
// scopes by dataset filename: for each real quote, how often does exact substring search locate exactly one
// message inside the owning build's file scope? Bucketed by quote length per the red-team review.
import { readFileSync } from "node:fs";
import { join } from "node:path";

interface UniverseMessage {
  file: string;
  smid: string;
  text: string;
}

interface EvidenceRow {
  runId: string;
  section: string;
  quote: string;
  file: string;
  smid: string;
}

interface BucketStats {
  n: number;
  uniqueExact: number;
  uniqueExactCorrect: number;
  multiExact: number;
  zeroExact: number;
}

// Mirrors packages/db normalizeForMatch so the normalized-branch comparison stays faithful.
function normalizeForMatch(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

// Assigns a quote to its red-team length bucket.
function bucketOf(quote: string): string {
  if (quote.length <= 8) return "len<=8";
  if (quote.length <= 16) return "len9-16";
  if (quote.length <= 32) return "len17-32";
  return "len>=33";
}

// Computes exact-match uniqueness statistics over all validated evidence quotes against intact scopes.
function main(): void {
  const repoRoot = process.cwd();
  const fixture = JSON.parse(readFileSync(join(repoRoot, "runtime/dev-state/spike-fixtures/spike-d-evidence.json"), "utf8")) as {
    universe: UniverseMessage[];
    evidence: EvidenceRow[];
    runFiles: Record<string, string[]>;
  };

  const byFile = new Map<string, UniverseMessage[]>();
  for (const message of fixture.universe) {
    const list = byFile.get(message.file) ?? [];
    list.push(message);
    byFile.set(message.file, list);
  }

  const buckets = new Map<string, BucketStats>();
  let normalizedOnlyMatches = 0;
  let skippedUncoveredScope = 0;
  for (const row of fixture.evidence) {
    const files = fixture.runFiles[row.runId] ?? [];
    if (files.length === 0 || files.some((file) => !byFile.has(file))) {
      skippedUncoveredScope += 1;
      continue;
    }
    const scope = files.flatMap((file) => byFile.get(file) ?? []);
    const exactHits = scope.filter((message) => message.text.includes(row.quote));
    const bucket = bucketOf(row.quote);
    const stats = buckets.get(bucket) ?? { n: 0, uniqueExact: 0, uniqueExactCorrect: 0, multiExact: 0, zeroExact: 0 };
    stats.n += 1;
    if (exactHits.length === 1) {
      stats.uniqueExact += 1;
      const hit = exactHits[0];
      if (hit !== undefined && hit.file === row.file && hit.smid === row.smid) {
        stats.uniqueExactCorrect += 1;
      }
    } else if (exactHits.length > 1) {
      stats.multiExact += 1;
    } else {
      stats.zeroExact += 1;
      const normalizedQuote = normalizeForMatch(row.quote);
      if (scope.some((message) => normalizeForMatch(message.text).includes(normalizedQuote))) {
        normalizedOnlyMatches += 1;
      }
    }
    buckets.set(bucket, stats);
  }

  console.log("spike-d bucket | n | uniqueExact | uniqueExact&correctMsg | multiExact | zeroExact");
  const order = ["len<=8", "len9-16", "len17-32", "len>=33"];
  const total: BucketStats = { n: 0, uniqueExact: 0, uniqueExactCorrect: 0, multiExact: 0, zeroExact: 0 };
  for (const key of order) {
    const stats = buckets.get(key);
    if (stats === undefined) continue;
    total.n += stats.n;
    total.uniqueExact += stats.uniqueExact;
    total.uniqueExactCorrect += stats.uniqueExactCorrect;
    total.multiExact += stats.multiExact;
    total.zeroExact += stats.zeroExact;
    console.log(
      `spike-d ${key} | ${stats.n} | ${stats.uniqueExact} (${((stats.uniqueExact / stats.n) * 100).toFixed(1)}%) | ${stats.uniqueExactCorrect} (${((stats.uniqueExactCorrect / stats.n) * 100).toFixed(1)}%) | ${stats.multiExact} (${((stats.multiExact / stats.n) * 100).toFixed(1)}%) | ${stats.zeroExact}`
    );
  }
  console.log(
    `spike-d TOTAL | ${total.n} | ${total.uniqueExact} (${((total.uniqueExact / total.n) * 100).toFixed(1)}%) | ${total.uniqueExactCorrect} (${((total.uniqueExactCorrect / total.n) * 100).toFixed(1)}%) | ${total.multiExact} (${((total.multiExact / total.n) * 100).toFixed(1)}%) | ${total.zeroExact}`
  );
  console.log(`spike-d zeroExact rows with normalized-only match: ${normalizedOnlyMatches} (repair must NOT use these; exact branch only)`);
  console.log(`spike-d skipped (scope not fully intact): ${skippedUncoveredScope}`);
}

main();
