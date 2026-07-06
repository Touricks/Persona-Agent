// Profile Build drift evaluator for repeated eval run artifacts. The content-layer primary
// judgment is embedding cosine similarity (see embedding-client.ts); character n-gram Jaccard
// is kept only as an explicit local fallback whose numbers must not be quoted externally.
// Calibration labels are never fabricated here: they come from the human calibration pack
// (calibration.ts) and are passed through verbatim.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  profileBuildCandidateDetailResponseSchema,
  type PersonaDocument,
  type ProfileCandidateObservationView,
  type ProfileSection
} from "@persona-memory/contracts";
import type { EvalDriftMetrics, EvalDriftSection, EvalRunRecord } from "@persona-memory/contracts/eval";
import { cosineSimilarity, type EmbeddingClient } from "../embedding-client";

const profileSections: ProfileSection[] = ["role_profile", "dialogue_style", "decision_action", "relationship_memory", "topic_memory"];

export const localNgramMethod = "local-char-ngram-jaccard.v1";
export const embeddingCosineMethod = "embedding-cosine.v1";

// Similarity backend contract: prime() batches expensive work once, similarity() is then synchronous.
export interface DriftSimilarityScorer {
  method: string;
  externallyQuotable: boolean;
  minimumAlignmentSimilarity: number;
  defaultContentThreshold: number;
  embeddingEndpointId?: string;
  prime(texts: string[]): Promise<void>;
  similarity(left: string, right: string): number;
}

export interface AnalyzeDriftInput {
  scorer?: DriftSimilarityScorer;
  contentSimilarityThreshold?: number;
  calibration?: EvalDriftMetrics["calibration"];
  runs: EvalRunRecord[];
  runsRoot: string;
}

// One aligned block pair surfaced for calibration sampling and reporting.
export interface DriftAlignedPair {
  roleKey: string;
  section: ProfileSection;
  leftRunId: string;
  rightRunId: string;
  leftText: string;
  rightText: string;
  similarity: number;
}

interface RunProfileBlocks {
  blocksBySection: Map<ProfileSection, DriftBlock[]>;
  record: EvalRunRecord;
}

interface DriftBlock {
  evidenceIds: Set<string>;
  key: string;
  text: string;
}

interface SectionAccumulator {
  blockCounts: number[];
  contentDenominator: number;
  contentDriftCount: number;
  evidenceDenominator: number;
  evidenceDistanceSum: number;
  pairCount: number;
  roleKey: string;
  section: ProfileSection;
  structureDenominator: number;
  structureUnmatchedCount: number;
}

interface PairMatch extends DriftAlignedPair {
  left: DriftBlock;
  right: DriftBlock;
  evidenceDistance: number;
}

// Builds the local character n-gram fallback scorer; its drift numbers are not externally quotable.
export function createLocalNgramScorer(): DriftSimilarityScorer {
  return {
    method: localNgramMethod,
    externallyQuotable: false,
    minimumAlignmentSimilarity: 0.15,
    defaultContentThreshold: 0.62,
    prime: async () => {},
    similarity: ngramSimilarity
  };
}

// Builds the embedding-cosine primary scorer on top of a primed EmbeddingClient.
// Thresholds: alignment floor 0.5 separates paraphrase pairs (observed ≥0.74 on this endpoint)
// from same-domain-different-claim pairs (observed ≤0.39); content threshold 0.85 is the plan's
// initial value and is finalized by the human calibration protocol (calibration.ts).
export function createEmbeddingScorer(client: EmbeddingClient): DriftSimilarityScorer {
  return {
    method: embeddingCosineMethod,
    externallyQuotable: true,
    minimumAlignmentSimilarity: 0.5,
    defaultContentThreshold: 0.85,
    embeddingEndpointId: client.endpointId,
    prime: async (texts) => {
      await client.embedBatch(texts);
    },
    similarity: (left, right) => round(cosineSimilarity(client.vectorFor(left), client.vectorFor(right)))
  };
}

// Analyzes repeated build outputs and returns section-level drift metrics.
export async function analyzeProfileBuildDrift(input: AnalyzeDriftInput): Promise<EvalDriftMetrics> {
  return (await runDriftAnalysis(input)).metrics;
}

// Returns every aligned block pair (calibration sampling input) using the same analysis core.
export async function collectDriftAlignedPairs(input: AnalyzeDriftInput): Promise<DriftAlignedPair[]> {
  return (await runDriftAnalysis(input)).alignedPairs;
}

// Shared analysis core: loads artifacts, primes the scorer, then accumulates the three drift layers.
async function runDriftAnalysis(input: AnalyzeDriftInput): Promise<{ metrics: EvalDriftMetrics; alignedPairs: DriftAlignedPair[] }> {
  const scorer = input.scorer ?? createLocalNgramScorer();
  const threshold = input.contentSimilarityThreshold ?? scorer.defaultContentThreshold;
  const runBlocks = input.runs.flatMap((record) => {
    const loaded = loadRunProfileBlocks(input.runsRoot, record);
    return loaded === undefined ? [] : [loaded];
  });
  await scorer.prime(
    runBlocks.flatMap((run) => [...run.blocksBySection.values()].flatMap((blocks) => blocks.map((block) => block.text)))
  );

  const byRole = groupBy(runBlocks, (run) => run.record.roleKey);
  const allSections: EvalDriftSection[] = [];
  const alignedPairs: PairMatch[] = [];
  const roles = [...byRole.entries()].sort((left, right) => left[0].localeCompare(right[0])).map(([roleKey, roleRuns]) => {
    const accumulators = new Map<ProfileSection, SectionAccumulator>();
    for (const section of profileSections) {
      accumulators.set(section, emptySectionAccumulator(roleKey, section));
    }

    for (let leftIndex = 0; leftIndex < roleRuns.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < roleRuns.length; rightIndex += 1) {
        for (const section of profileSections) {
          const matches = compareSectionPair({
            accumulator: requiredAccumulator(accumulators, section),
            left: roleRuns[leftIndex]!,
            right: roleRuns[rightIndex]!,
            section,
            scorer,
            threshold
          });
          alignedPairs.push(...matches);
        }
      }
    }

    const sections = profileSections.map((section) => finalizeSection(requiredAccumulator(accumulators, section), roleRuns.length)).filter((section) => section.pairCount > 0);
    allSections.push(...sections);
    return { roleKey, runCount: roleRuns.length, sections };
  });

  return {
    metrics: {
      method: scorer.method,
      contentSimilarityThreshold: threshold,
      ...(scorer.embeddingEndpointId === undefined ? {} : { embeddingEndpointId: scorer.embeddingEndpointId }),
      roles,
      sections: allSections,
      ...(input.calibration === undefined ? {} : { calibration: input.calibration })
    },
    alignedPairs
  };
}

// Loads one run's PersonaDocument and accepted observation evidence from local artifacts.
function loadRunProfileBlocks(runsRoot: string, record: EvalRunRecord): RunProfileBlocks | undefined {
  const previewPath = join(runsRoot, record.runId, "persona-document-preview.json");
  const tracePath = join(runsRoot, record.runId, "profile-build-trace.json");
  if (!existsSync(previewPath) || !existsSync(tracePath)) {
    return undefined;
  }

  const preview = JSON.parse(readFileSync(previewPath, "utf8")) as { personaDocument?: PersonaDocument };
  if (preview.personaDocument === undefined) {
    return undefined;
  }

  const trace = JSON.parse(readFileSync(tracePath, "utf8")) as Record<string, unknown>;
  const candidateDetail = profileBuildCandidateDetailResponseSchema.parse(trace.candidateDetail);
  const evidenceByClaim = buildEvidenceBySectionClaim(
    candidateDetail.candidatesByTargetRole.flatMap((group) => group.sections.flatMap((section) => section.observations))
  );
  return {
    record,
    blocksBySection: extractDocumentBlocks(preview.personaDocument, evidenceByClaim)
  };
}

// Builds accepted-observation evidence sets keyed by section and exact claim text.
function buildEvidenceBySectionClaim(observations: ProfileCandidateObservationView[]): Map<string, Set<string>> {
  const evidenceByClaim = new Map<string, Set<string>>();
  for (const observation of observations) {
    if (observation.verification.validationStatus !== "accepted") {
      continue;
    }

    const key = sectionClaimKey(observation.section, observation.claim);
    const evidence = evidenceByClaim.get(key) ?? new Set<string>();
    for (const evidenceRefId of observation.verification.evidenceRefIds) {
      evidence.add(evidenceRefId);
    }
    evidenceByClaim.set(key, evidence);
  }

  return evidenceByClaim;
}

// Extracts comparable blocks from all five PersonaDocument sections.
function extractDocumentBlocks(document: PersonaDocument, evidenceByClaim: Map<string, Set<string>>): Map<ProfileSection, DriftBlock[]> {
  return new Map<ProfileSection, DriftBlock[]>([
    [
      "role_profile",
      [
        ...document.roleProfile.identityFacts.map((fact) => block("role_profile", fact.factId, fact.statement, evidenceByClaim)),
        ...document.roleProfile.valuesAndMotivations.map((pattern) => block("role_profile", pattern.patternId, pattern.summary, evidenceByClaim)),
        ...document.roleProfile.preferencesAndBoundaries.map((pattern) => block("role_profile", pattern.patternId, pattern.summary, evidenceByClaim))
      ]
    ],
    [
      "dialogue_style",
      [
        ...document.dialogueStyleProfile.tonePatterns.map((pattern) => block("dialogue_style", pattern.patternId, pattern.summary, evidenceByClaim)),
        ...document.dialogueStyleProfile.expressionPatterns.map((pattern) => block("dialogue_style", pattern.patternId, pattern.summary, evidenceByClaim)),
        ...document.dialogueStyleProfile.repairAndBoundaryPatterns.map((pattern) =>
          block("dialogue_style", pattern.patternId, pattern.summary, evidenceByClaim)
        )
      ]
    ],
    ["decision_action", decisionBlocks(document.decisionActionProfile, evidenceByClaim)],
    [
      "relationship_memory",
      document.relationshipMemories.flatMap((memory) => relationshipMemoryBlocks(memory, evidenceByClaim))
    ],
    ["topic_memory", document.topicMemories.flatMap((memory) => topicMemoryBlocks(memory, evidenceByClaim))]
  ]);
}

// Extracts decision blocks tolerantly across document shapes: ADR-019 v12 stores a flat append-only
// record list (decisionActionProfile.records — one block per record, keyed by entryId, text = record
// content), while eval/runs history artifacts keep the v11 three-bucket pattern lists
// (goal/tradeoff/risk-and-evidence). Duck-typed exactly like relationshipMemoryBlocks — history
// artifacts are plain JSON, never zod-parsed here.
function decisionBlocks(profile: PersonaDocument["decisionActionProfile"], evidenceByClaim: Map<string, Set<string>>): DriftBlock[] {
  const record = profile as unknown as Record<string, unknown>;
  const records = Array.isArray(record.records) ? (record.records as Array<Record<string, unknown>>) : undefined;
  if (records !== undefined) {
    return records.map((entry) => {
      const entryId = typeof entry.entryId === "string" ? entry.entryId : "record_unknown";
      const content = typeof entry.content === "string" ? entry.content : "";
      return block("decision_action", entryId, content, evidenceByClaim);
    });
  }

  // v11 three-bucket aggregate artifact shape.
  const goalPatterns = Array.isArray(record.goalPatterns) ? (record.goalPatterns as Array<{ patternId: string; summary: string }>) : [];
  const tradeoffPatterns = Array.isArray(record.tradeoffPatterns) ? (record.tradeoffPatterns as Array<{ patternId: string; summary: string }>) : [];
  const riskPatterns = Array.isArray(record.riskAndEvidencePatterns) ? (record.riskAndEvidencePatterns as Array<{ patternId: string; summary: string }>) : [];
  return [
    ...goalPatterns.map((pattern) => block("decision_action", pattern.patternId, pattern.summary, evidenceByClaim)),
    ...tradeoffPatterns.map((pattern) => block("decision_action", pattern.patternId, pattern.summary, evidenceByClaim)),
    ...riskPatterns.map((pattern) => block("decision_action", pattern.patternId, pattern.summary, evidenceByClaim))
  ];
}

// Extracts topic blocks tolerantly across document shapes: ADR-019 v12 stores append-only per-build
// entries[] per topic (file-style layering, keys prefixed `${topicKey}:${entryId}:`), while eval/runs
// history artifacts keep the v11 flat aggregate (stance/preference + ongoing-thread pattern lists
// directly on the memory, keys `${topicKey}:${patternId}`). Duck-typed exactly like
// relationshipMemoryBlocks — history artifacts are plain JSON, never zod-parsed here.
function topicMemoryBlocks(memory: PersonaDocument["topicMemories"][number], evidenceByClaim: Map<string, Set<string>>): DriftBlock[] {
  const record = memory as unknown as Record<string, unknown>;
  const topicKey = typeof record.topicKey === "string" ? record.topicKey : "topic_unknown";
  const entries = Array.isArray(record.entries) ? (record.entries as Array<Record<string, unknown>>) : undefined;
  if (entries === undefined) {
    // v1 flat aggregate artifact shape.
    return topicItemBlocks(topicKey, "", record, evidenceByClaim);
  }

  return entries.flatMap((entry) => {
    const entryId = typeof entry.entryId === "string" ? entry.entryId : "entry_unknown";
    return topicItemBlocks(topicKey, `${entryId}:`, entry, evidenceByClaim);
  });
}

// Maps one v11 aggregate or one v12 entry record into keyed topic drift blocks.
function topicItemBlocks(topicKey: string, entryPrefix: string, container: Record<string, unknown>, evidenceByClaim: Map<string, Set<string>>): DriftBlock[] {
  const stanceOrPreference = Array.isArray(container.stanceOrPreference) ? (container.stanceOrPreference as Array<{ patternId: string; summary: string }>) : [];
  const ongoingThreads = Array.isArray(container.ongoingThreads) ? (container.ongoingThreads as Array<{ patternId: string; summary: string }>) : [];

  return [
    ...stanceOrPreference.map((pattern) => block("topic_memory", `${topicKey}:${entryPrefix}${pattern.patternId}`, pattern.summary, evidenceByClaim)),
    ...ongoingThreads.map((pattern) => block("topic_memory", `${topicKey}:${entryPrefix}${pattern.patternId}`, pattern.summary, evidenceByClaim))
  ];
}

// Extracts relationship blocks tolerantly across document shapes: B6a v2 stores append-only
// per-build `entries[]` per counterpart (file-style layering), while eval/runs history artifacts
// keep the v1 flat aggregate. Keys stay counterpart-scoped (entry-scoped in v2) so the drift report
// can single out the relationship domain — appended entries legitimately register as content drift
// every build under the file-style tier (roadmap §7 单列口径), which must not be misread as
// tier-caused degradation in the other four domains.
function relationshipMemoryBlocks(
  memory: PersonaDocument["relationshipMemories"][number],
  evidenceByClaim: Map<string, Set<string>>
): DriftBlock[] {
  const record = memory as unknown as Record<string, unknown>;
  const counterpartRoleId = typeof record.counterpartRoleId === "string" ? record.counterpartRoleId : "counterpart_unknown";
  const entries = Array.isArray(record.entries) ? (record.entries as Array<Record<string, unknown>>) : undefined;
  if (entries === undefined) {
    // v1 flat aggregate artifact shape (history artifacts are plain JSON, never zod-parsed here).
    return relationshipItemBlocks(counterpartRoleId, "", record, evidenceByClaim);
  }

  return entries.flatMap((entry) => {
    const entryId = typeof entry.entryId === "string" ? entry.entryId : "entry_unknown";
    return relationshipItemBlocks(counterpartRoleId, `${entryId}:`, entry, evidenceByClaim);
  });
}

// Maps one v1 aggregate or one v2 entry record into keyed relationship drift blocks. ADR-019 v12 entries
// may additionally carry perceivedCounterpartView items ("how the counterpart sees the target"); each
// emits its own block keyed by viewId with the statement as text (the verbatim evidence quotes are never
// drifted). Absent in v1 aggregates and pre-v12 entries — Array.isArray guards keep both shapes tolerant.
function relationshipItemBlocks(
  counterpartRoleId: string,
  entryPrefix: string,
  container: Record<string, unknown>,
  evidenceByClaim: Map<string, Set<string>>
): DriftBlock[] {
  const facts = Array.isArray(container.knownFactsAboutCounterpart)
    ? (container.knownFactsAboutCounterpart as Array<{ factId: string; statement: string }>)
    : [];
  const patterns = Array.isArray(container.interactionPatterns)
    ? (container.interactionPatterns as Array<{ patternId: string; summary: string }>)
    : [];
  const boundaries = Array.isArray(container.relationshipBoundaries)
    ? (container.relationshipBoundaries as Array<{ patternId: string; summary: string }>)
    : [];
  const perceivedViews = Array.isArray(container.perceivedCounterpartView)
    ? (container.perceivedCounterpartView as Array<{ viewId: string; statement: string }>)
    : [];

  return [
    ...facts.map((fact) => block("relationship_memory", `${counterpartRoleId}:${entryPrefix}${fact.factId}`, fact.statement, evidenceByClaim)),
    ...patterns.map((pattern) => block("relationship_memory", `${counterpartRoleId}:${entryPrefix}${pattern.patternId}`, pattern.summary, evidenceByClaim)),
    ...boundaries.map((pattern) => block("relationship_memory", `${counterpartRoleId}:${entryPrefix}${pattern.patternId}`, pattern.summary, evidenceByClaim)),
    ...perceivedViews.map((view) => block("relationship_memory", `${counterpartRoleId}:${entryPrefix}${view.viewId}`, view.statement, evidenceByClaim))
  ];
}

// Creates one comparable drift block with evidence refs matched by section and claim text.
function block(section: ProfileSection, key: string, text: string, evidenceByClaim: Map<string, Set<string>>): DriftBlock {
  return {
    key,
    text,
    evidenceIds: new Set(evidenceByClaim.get(sectionClaimKey(section, text)) ?? [])
  };
}

// Compares one domain section across two runs and accumulates structure/content/evidence drift.
function compareSectionPair(input: {
  accumulator: SectionAccumulator;
  left: RunProfileBlocks;
  right: RunProfileBlocks;
  section: ProfileSection;
  scorer: DriftSimilarityScorer;
  threshold: number;
}): PairMatch[] {
  const leftBlocks = input.left.blocksBySection.get(input.section) ?? [];
  const rightBlocks = input.right.blocksBySection.get(input.section) ?? [];
  input.accumulator.pairCount += 1;
  input.accumulator.blockCounts.push(leftBlocks.length, rightBlocks.length);

  const matches = greedyAlignBlocks(leftBlocks, rightBlocks, input.scorer);
  const unmatchedCount = leftBlocks.length + rightBlocks.length - matches.length * 2;
  const unionCount = matches.length + unmatchedCount;
  input.accumulator.structureUnmatchedCount += unmatchedCount;
  input.accumulator.structureDenominator += unionCount;

  const pairMatches: PairMatch[] = matches.map((match) => ({
    roleKey: input.accumulator.roleKey,
    section: input.section,
    leftRunId: input.left.record.runId,
    rightRunId: input.right.record.runId,
    leftText: match.left.text,
    rightText: match.right.text,
    left: match.left,
    right: match.right,
    similarity: match.similarity,
    evidenceDistance: jaccardDistance(match.left.evidenceIds, match.right.evidenceIds)
  }));
  input.accumulator.contentDenominator += pairMatches.length;
  input.accumulator.contentDriftCount += pairMatches.filter((match) => match.similarity < input.threshold).length;
  input.accumulator.evidenceDenominator += pairMatches.length;
  input.accumulator.evidenceDistanceSum += pairMatches.reduce((total, match) => total + match.evidenceDistance, 0);
  return pairMatches;
}

// Greedily aligns blocks by scorer similarity above the scorer's alignment floor.
function greedyAlignBlocks(
  leftBlocks: DriftBlock[],
  rightBlocks: DriftBlock[],
  scorer: DriftSimilarityScorer
): Array<{ left: DriftBlock; right: DriftBlock; similarity: number }> {
  const candidates = leftBlocks.flatMap((left, leftIndex) =>
    rightBlocks.map((right, rightIndex) => ({ left, leftIndex, right, rightIndex, similarity: scorer.similarity(left.text, right.text) }))
  );
  const usedLeft = new Set<number>();
  const usedRight = new Set<number>();
  const matches: Array<{ left: DriftBlock; right: DriftBlock; similarity: number }> = [];
  for (const candidate of candidates.sort((left, right) => right.similarity - left.similarity)) {
    if (candidate.similarity < scorer.minimumAlignmentSimilarity || usedLeft.has(candidate.leftIndex) || usedRight.has(candidate.rightIndex)) {
      continue;
    }

    usedLeft.add(candidate.leftIndex);
    usedRight.add(candidate.rightIndex);
    matches.push({ left: candidate.left, right: candidate.right, similarity: candidate.similarity });
  }

  return matches;
}

// Computes character trigram Jaccard similarity for the local no-embedding fallback scorer.
function ngramSimilarity(left: string, right: string): number {
  const leftTokens = charNgrams(left);
  const rightTokens = charNgrams(right);
  const union = new Set([...leftTokens, ...rightTokens]);
  if (union.size === 0) {
    return 1;
  }

  const intersection = [...leftTokens].filter((token) => rightTokens.has(token)).length;
  return round(intersection / union.size);
}

// Builds normalized character trigrams for multilingual profile text.
function charNgrams(value: string): Set<string> {
  const normalized = normalizeText(value);
  if (normalized.length <= 3) {
    return new Set(normalized.length === 0 ? [] : [normalized]);
  }

  const grams = new Set<string>();
  for (let index = 0; index <= normalized.length - 3; index += 1) {
    grams.add(normalized.slice(index, index + 3));
  }

  return grams;
}

// Computes Jaccard distance for evidence reference sets.
function jaccardDistance(left: Set<string>, right: Set<string>): number {
  const union = new Set([...left, ...right]);
  if (union.size === 0) {
    return 0;
  }

  const intersection = [...left].filter((value) => right.has(value)).length;
  return round(1 - intersection / union.size);
}

// Creates an empty accumulator for one role/section.
function emptySectionAccumulator(roleKey: string, section: ProfileSection): SectionAccumulator {
  return {
    roleKey,
    section,
    pairCount: 0,
    blockCounts: [],
    structureUnmatchedCount: 0,
    structureDenominator: 0,
    contentDriftCount: 0,
    contentDenominator: 0,
    evidenceDistanceSum: 0,
    evidenceDenominator: 0
  };
}

// Finalizes one section accumulator into report metrics.
function finalizeSection(accumulator: SectionAccumulator, runCount: number): EvalDriftSection {
  const blockCounts = accumulator.blockCounts.length === 0 ? [0] : accumulator.blockCounts;
  return {
    roleKey: accumulator.roleKey,
    section: accumulator.section,
    runCount,
    pairCount: accumulator.pairCount,
    blockCountRange: [Math.min(...blockCounts), Math.max(...blockCounts)],
    structure: rate(accumulator.structureUnmatchedCount, accumulator.structureDenominator),
    content: rate(accumulator.contentDriftCount, accumulator.contentDenominator),
    evidence: rate(accumulator.evidenceDistanceSum, accumulator.evidenceDenominator)
  };
}

// Builds a rate object with fixed precision.
function rate(numerator: number, denominator: number): EvalDriftSection["content"] {
  return { numerator: round(numerator), denominator: round(denominator), rate: denominator === 0 ? 0 : round(numerator / denominator) };
}

// Returns a required section accumulator.
function requiredAccumulator(accumulators: Map<ProfileSection, SectionAccumulator>, section: ProfileSection): SectionAccumulator {
  const accumulator = accumulators.get(section);
  if (accumulator === undefined) {
    throw new Error(`Missing drift accumulator for ${section}`);
  }

  return accumulator;
}

// Groups values by a string key while preserving all entries.
function groupBy<T>(values: T[], keyFor: (value: T) => string): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const value of values) {
    const key = keyFor(value);
    grouped.set(key, [...(grouped.get(key) ?? []), value]);
  }

  return grouped;
}

// Builds the evidence lookup key for a section claim.
function sectionClaimKey(section: ProfileSection, claim: string): string {
  return `${section}:${normalizeText(claim)}`;
}

// Normalizes text for evidence-claim matching.
function normalizeText(value: string): string {
  return value.trim().replace(/\s+/gu, "").toLowerCase();
}

// Rounds report numbers to four decimals.
function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}
