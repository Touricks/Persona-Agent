// Pure per-section Profile Build merge functions (roadmap p3 §7 B6a): the RAG-seam render/apply pair
// plus the memory-cadence tier rules and deterministic text-level dedup. This module owns the
// section-scoped merge mechanics (relationship file-style pending entries, dialogue/decision example
// absorption, role_profile capped revisions, topic append) so the service file keeps only the
// document-level orchestration (changedSections aggregation, model section summaries, hash, sort).
// It carries no stateful store objects — the PersonaDocument passed in is the single truth carrier and
// is mutated in place; transient build state (caps, touched counterparts, warnings) lives on a plain
// context value threaded through, never a parallel document store.
import { createHash } from "node:crypto";
import type {
  PersonaDocument,
  ProfileCandidateObservationView,
  ProfileFact,
  ProfileMergeDecision,
  ProfileMergeSubsection,
  ProfilePattern,
  ProfileSection,
  RelationshipMemory,
  RelationshipMemoryEntry
} from "@persona-memory/contracts";
import type { ProfileMergeCounterpartCandidate, ProfileMergeTargetInput } from "@persona-memory/db";

// Per-build merge-cadence caps (roadmap §7 four-tier rules). role_profile counts merge_into +
// conflict_replace applied revisions; dialogue_style/decision_action count only conflict_replace
// writable revisions (merge_into there only absorbs examples and never counts). Over-cap revisions are
// deterministically downgraded to conflict_keep_existing (a no-op read) — never to add, which would
// keep the conflict text as a new item. Degraded (target-not-found) decisions never count.
export const mergePolicyCaps = {
  roleProfileMaxRevisionsPerBuild: 5,
  dialogueStyleMaxConflictRevisionsPerBuild: 3,
  decisionActionMaxConflictRevisionsPerBuild: 3
} as const;

// Maps each model subsection to the five-domain section that owns it.
export const mergeSubsectionSections: Record<ProfileMergeSubsection, ProfileSection> = {
  identityFacts: "role_profile",
  valuesAndMotivations: "role_profile",
  preferencesAndBoundaries: "role_profile",
  tonePatterns: "dialogue_style",
  expressionPatterns: "dialogue_style",
  repairAndBoundaryPatterns: "dialogue_style",
  goalPatterns: "decision_action",
  tradeoffPatterns: "decision_action",
  riskAndEvidencePatterns: "decision_action",
  knownFactsAboutCounterpart: "relationship_memory",
  interactionPatterns: "relationship_memory",
  relationshipBoundaries: "relationship_memory",
  stanceOrPreference: "topic_memory",
  ongoingThreads: "topic_memory"
};

// Newest relationship entries rendered per scope-hit counterpart (file-style layered read window).
const RELATIONSHIP_RENDER_ENTRIES = 3;
// Placeholder set on a freshly created pending entry; always overwritten by finalizeRelationshipEntries
// before the document is hashed or parsed (a pending entry is only created once an add is confirmed).
const PENDING_ENTRY_PLACEHOLDER = "构建记录待生成。";

// One accepted observation resolved for merge, with its counterpart pre-resolved for relationship.
export interface ResolvedMergeObservation {
  observation: ProfileCandidateObservationView;
  counterpartRoleId?: string;
}

// One section-apply input: an accepted observation, its optional model decision, and (for relationship)
// its pre-resolved counterpart. A missing decision means "apply deterministically" (add).
export interface SectionDecisionInput {
  observation: ProfileCandidateObservationView;
  counterpartRoleId?: string;
  decision?: ProfileMergeDecision;
}

// Per-section applied-revision counters for cap enforcement (only the three capped sections).
export interface MergeCapCounters {
  role_profile: number;
  dialogue_style: number;
  decision_action: number;
}

// Transient per-build merge-apply state threaded through the section applicators. Not a document store:
// the PersonaDocument stays the single truth carrier; this only holds build-scoped bookkeeping.
export interface MergeApplyContext {
  runId: string;
  sourceDocumentIds: readonly string[];
  previousDocument?: PersonaDocument;
  counterpartCandidates: ProfileMergeCounterpartCandidate[];
  caps: MergeCapCounters;
  touchedCounterparts: Set<string>;
  warnings: string[];
}

// Scope derived from this build's observations, limiting which relationship/topic sections render in full.
export interface MergeRenderScope {
  counterpartRoleIds: readonly string[];
  topicKeys: readonly string[];
}

type FoundDocumentItem =
  | { kind: "fact"; fact: ProfileFact; entryId?: string }
  | { kind: "pattern"; pattern: ProfilePattern; entryId?: string };

// Builds the transient merge-apply context from one target's merge input and any pre-computed warnings.
export function createMergeApplyContext(targetInput: ProfileMergeTargetInput, initialWarnings: string[]): MergeApplyContext {
  return {
    runId: targetInput.run.id,
    sourceDocumentIds: targetInput.run.sourceDocumentIds,
    ...(targetInput.previousDocument === undefined ? {} : { previousDocument: targetInput.previousDocument }),
    counterpartCandidates: targetInput.counterpartCandidates,
    caps: { role_profile: 0, dialogue_style: 0, decision_action: 0 },
    touchedCounterparts: new Set<string>(),
    warnings: [...initialWarnings]
  };
}

// Derives the render scope (hit counterparts and topic keys) from this build's resolved observations.
export function deriveMergeScope(observations: readonly ResolvedMergeObservation[]): MergeRenderScope {
  const counterpartRoleIds = uniqueStrings(
    observations.flatMap((resolved) => (resolved.counterpartRoleId === undefined ? [] : [resolved.counterpartRoleId]))
  );
  const topicKeys = uniqueStrings(
    observations
      .filter((resolved) => resolved.observation.section === "topic_memory")
      .map((resolved) => extractTopicKey(resolved.observation))
  );
  return { counterpartRoleIds, topicKeys };
}

// Renders one document section for the model (RAG seam): role/dialogue/decision render fully; topic
// renders the full topicKey index plus full text only for scope-hit topics; relationship renders each
// counterpart's currentSummary plus the latest N entries only for scope-hit counterparts.
export function renderSectionForMerge(document: PersonaDocument, section: ProfileSection, scope: MergeRenderScope): unknown {
  if (section === "role_profile") {
    return {
      summary: document.roleProfile.summary,
      identityFacts: document.roleProfile.identityFacts.map(renderFactForModel),
      valuesAndMotivations: document.roleProfile.valuesAndMotivations.map(renderPatternForModel),
      preferencesAndBoundaries: document.roleProfile.preferencesAndBoundaries.map(renderPatternForModel)
    };
  }
  if (section === "dialogue_style") {
    return {
      summary: document.dialogueStyleProfile.summary,
      tonePatterns: document.dialogueStyleProfile.tonePatterns.map(renderPatternForModel),
      expressionPatterns: document.dialogueStyleProfile.expressionPatterns.map(renderPatternForModel),
      repairAndBoundaryPatterns: document.dialogueStyleProfile.repairAndBoundaryPatterns.map(renderPatternForModel)
    };
  }
  if (section === "decision_action") {
    return {
      summary: document.decisionActionProfile.summary,
      goalPatterns: document.decisionActionProfile.goalPatterns.map(renderPatternForModel),
      tradeoffPatterns: document.decisionActionProfile.tradeoffPatterns.map(renderPatternForModel),
      riskAndEvidencePatterns: document.decisionActionProfile.riskAndEvidencePatterns.map(renderPatternForModel)
    };
  }
  if (section === "relationship_memory") {
    return document.relationshipMemories.map((memory) => renderRelationshipMemoryForModel(memory, scope));
  }
  return document.topicMemories.map((memory) => {
    const base = { topicKey: memory.topicKey, normalizedTopic: memory.normalizedTopic };
    if (!scope.topicKeys.includes(memory.topicKey)) {
      return base;
    }
    return {
      ...base,
      summary: memory.summary,
      stanceOrPreference: memory.stanceOrPreference.map(renderPatternForModel),
      ongoingThreads: memory.ongoingThreads.map(renderPatternForModel)
    };
  });
}

// Renders one relationship memory: index line for non-scope counterparts; currentSummary plus the latest
// N entries (with item ids the model may reference) for scope-hit counterparts.
function renderRelationshipMemoryForModel(memory: RelationshipMemory, scope: MergeRenderScope): Record<string, unknown> {
  const base = { counterpartRoleId: memory.counterpartRoleId, currentSummary: memory.currentSummary };
  if (!scope.counterpartRoleIds.includes(memory.counterpartRoleId)) {
    return base;
  }
  const latest = memory.entries.slice(-RELATIONSHIP_RENDER_ENTRIES);
  return {
    ...base,
    entries: latest.map((entry) => ({
      entryId: entry.entryId,
      importOrdinal: entry.importOrdinal,
      knownFactsAboutCounterpart: entry.knownFactsAboutCounterpart.map(renderFactForModel),
      interactionPatterns: entry.interactionPatterns.map(renderPatternForModel),
      relationshipBoundaries: entry.relationshipBoundaries.map(renderPatternForModel)
    }))
  };
}

// Renders one fact item with its stable id for model reference.
function renderFactForModel(fact: ProfileFact): Record<string, unknown> {
  return { itemId: fact.factId, text: fact.statement };
}

// Renders one pattern item with its stable id and bounded examples for model reference.
function renderPatternForModel(pattern: ProfilePattern): Record<string, unknown> {
  return {
    itemId: pattern.patternId,
    text: pattern.summary,
    ...(pattern.examples === undefined || pattern.examples.length === 0 ? {} : { examples: pattern.examples.slice(0, 2) })
  };
}

// Renders one resolved observation with bounded evidence quotes for the model input.
export function renderObservationForModel(resolved: ResolvedMergeObservation): Record<string, unknown> {
  const observation = resolved.observation;
  const scopeHint = parseRecord(observation.scope.scopeHint);
  const topicLabel = typeof scopeHint.topicLabel === "string" ? scopeHint.topicLabel.trim() : "";
  return {
    observationRecordId: observation.observationRecordId,
    section: observation.section,
    claim: observation.claim,
    evidenceQuotes: uniqueStrings(observation.verification.evidenceRefs.map((evidence) => evidence.quote)).slice(0, 3),
    ...(topicLabel.length === 0 ? {} : { topicLabel }),
    ...(resolved.counterpartRoleId === undefined ? {} : { counterpartRoleId: resolved.counterpartRoleId })
  };
}

// Applies all decisions for one section, mutating the document in place; returns whether it changed.
// Observations are processed in observationRecordId order so cap enforcement and relationship item order
// are deterministic and reproducible on replay. A missing decision is applied deterministically (add);
// a degraded decision falls through to the same deterministic add.
export function applySectionDecisions(
  document: PersonaDocument,
  section: ProfileSection,
  inputs: readonly SectionDecisionInput[],
  ctx: MergeApplyContext
): boolean {
  let changed = false;
  const ordered = [...inputs].sort((left, right) =>
    left.observation.observationRecordId.localeCompare(right.observation.observationRecordId)
  );
  for (const input of ordered) {
    if (input.decision === undefined) {
      if (applyObservationDeterministically(document, section, input, ctx)) {
        changed = true;
      }
      continue;
    }
    const outcome = applyOneMergeDecision(document, section, input, input.decision, ctx);
    if (outcome === "changed") {
      changed = true;
    } else if (outcome === "degraded" && applyObservationDeterministically(document, section, input, ctx)) {
      changed = true;
    }
  }
  return changed;
}

// Applies one model decision to the section and reports whether content changed, stayed, or degraded.
function applyOneMergeDecision(
  document: PersonaDocument,
  section: ProfileSection,
  input: SectionDecisionInput,
  decision: ProfileMergeDecision,
  ctx: MergeApplyContext
): "changed" | "unchanged" | "degraded" {
  const observation = input.observation;
  if (mergeSubsectionSections[decision.subsection] !== section) {
    ctx.warnings.push(
      `merge decision degraded for observation ${observation.observationRecordId}: subsection ${decision.subsection} is outside section ${section}`
    );
    return "degraded";
  }

  if (decision.action === "add") {
    return applyAddDecision(document, section, input, decision, ctx);
  }

  const target = findDocumentItem(document, section, decision.targetItemId);
  if (target === undefined) {
    ctx.warnings.push(
      `merge decision degraded for observation ${observation.observationRecordId}: target item ${decision.targetItemId ?? "missing"} was not found`
    );
    return "degraded";
  }

  // Read-only actions may reference items in any (including old) relationship entry with no effect.
  if (decision.action === "duplicate" || decision.action === "conflict_keep_existing") {
    return "unchanged";
  }

  // Relationship iron rule: old entries are never rewritten. A writable action targeting an existing
  // relationship item deterministically downgrades to conflict_keep_existing (opinion evolution must
  // arrive as a NEW entry via add, coexisting with the old one).
  if (section === "relationship_memory") {
    ctx.warnings.push(
      `relationship writable decision for observation ${observation.observationRecordId} downgraded to conflict_keep_existing: old entry ${target.entryId ?? "unknown"} is never rewritten (旧 entry 永不改写)`
    );
    return "unchanged";
  }

  // role_profile merge_into with no revisedSummary carries no new refinement — treat as duplicate.
  if (section === "role_profile" && decision.action === "merge_into" && decision.revisedSummary === undefined) {
    ctx.warnings.push(
      `merge decision for observation ${observation.observationRecordId} treated as duplicate: merge_into without revisedSummary`
    );
    return "unchanged";
  }

  // Cap the writable revisions that count toward the per-build budget; over-cap downgrades to a no-op.
  const cappedSection =
    section === "role_profile" || section === "dialogue_style" || section === "decision_action" ? section : undefined;
  if (cappedSection !== undefined && isCappedRevision(cappedSection, decision)) {
    if (ctx.caps[cappedSection] >= capLimitFor(cappedSection)) {
      ctx.warnings.push(
        `merge revision for observation ${observation.observationRecordId} in section ${cappedSection} downgraded to conflict_keep_existing: over per-build revision cap ${capLimitFor(cappedSection)}`
      );
      return "unchanged";
    }
    const outcome = applyWritableRevision(section, target, input, decision);
    if (outcome === "changed") {
      ctx.caps[cappedSection] += 1;
    }
    return outcome;
  }

  return applyWritableRevision(section, target, input, decision);
}

// Applies an add decision: relationship adds accumulate into this build's pending entry (text-deduped
// across all entries); non-relationship adds append into the routed subsection (id + text deduped).
function applyAddDecision(
  document: PersonaDocument,
  section: ProfileSection,
  input: SectionDecisionInput,
  decision: ProfileMergeDecision,
  ctx: MergeApplyContext
): "changed" | "unchanged" | "degraded" {
  const observation = input.observation;
  if (section === "relationship_memory") {
    const counterpartRoleId = input.counterpartRoleId;
    if (counterpartRoleId === undefined) {
      ctx.warnings.push(`merge decision degraded for observation ${observation.observationRecordId}: relationship counterpart is unresolved`);
      return "degraded";
    }
    return applyRelationshipAdd(document, ctx, counterpartRoleId, decision.subsection, observation) ? "changed" : "unchanged";
  }

  const container = resolveSubsectionContainer(document, decision, observation);
  if (container === undefined) {
    ctx.warnings.push(`merge decision degraded for observation ${observation.observationRecordId}: subsection container could not be resolved`);
    return "degraded";
  }
  const appended =
    container.facts !== undefined
      ? appendUniqueFact(container.facts, buildProfileFact(observation))
      : appendUniquePattern(container.patterns ?? [], buildProfilePattern(observation));
  if (appended) {
    container.refreshBucketSummary?.();
    return "changed";
  }
  return "unchanged";
}

// Applies one writable revision (merge_into / conflict_replace) per the section tier rules.
function applyWritableRevision(
  section: ProfileSection,
  target: FoundDocumentItem,
  input: SectionDecisionInput,
  decision: ProfileMergeDecision
): "changed" | "unchanged" {
  const observation = input.observation;
  const quotes = uniqueStrings(observation.verification.evidenceRefs.map((evidence) => evidence.quote));

  if (section === "role_profile") {
    // Revision-style tier: both merge_into and conflict_replace revise the item text (and absorb examples).
    const revisedText = normalizeMergeText(decision.revisedSummary ?? observation.claim);
    if (target.kind === "fact") {
      const changed = target.fact.statement !== revisedText;
      target.fact.statement = revisedText;
      return changed ? "changed" : "unchanged";
    }
    const before = target.pattern.summary;
    target.pattern.summary = revisedText;
    target.pattern.examples = mergeExamples(target.pattern.examples, quotes);
    return before !== revisedText || target.pattern.examples.length > 0 ? "changed" : "unchanged";
  }

  // dialogue_style / decision_action append-style tier (patterns only).
  if (target.kind === "fact") {
    return "unchanged";
  }
  if (decision.action === "merge_into") {
    // merge_into discards revisedSummary and only absorbs evidence quotes into examples (text-deduped).
    const before = target.pattern.examples ?? [];
    const merged = mergeExamples(before, quotes);
    target.pattern.examples = merged;
    return merged.length === before.length ? "unchanged" : "changed";
  }
  // conflict_replace stays a summary revision (and absorbs examples) but is budgeted per build.
  target.pattern.summary = normalizeMergeText(decision.revisedSummary ?? observation.claim);
  target.pattern.examples = mergeExamples(target.pattern.examples, quotes);
  return "changed";
}

// Applies one observation deterministically (no model decision): routes to the section's default
// subsection and appends with id + text dedup; relationship adds go through the pending-entry path.
function applyObservationDeterministically(
  document: PersonaDocument,
  section: ProfileSection,
  input: SectionDecisionInput,
  ctx: MergeApplyContext
): boolean {
  const observation = input.observation;
  if (observation.targetRoleId !== document.targetRoleId || observation.verification.validationStatus !== "accepted") {
    return false;
  }

  if (section === "role_profile") {
    return appendUniqueFact(document.roleProfile.identityFacts, buildProfileFact(observation));
  }
  if (section === "dialogue_style") {
    return appendUniquePattern(document.dialogueStyleProfile.tonePatterns, buildProfilePattern(observation));
  }
  if (section === "decision_action") {
    return appendUniquePattern(document.decisionActionProfile.goalPatterns, buildProfilePattern(observation));
  }
  if (section === "relationship_memory") {
    const counterpartRoleId =
      input.counterpartRoleId ?? resolveRelationshipCounterpartRoleId(document, observation, ctx.counterpartCandidates, ctx.warnings);
    if (counterpartRoleId === undefined) {
      return false;
    }
    return applyRelationshipAdd(document, ctx, counterpartRoleId, "interactionPatterns", observation);
  }
  return applyTopicObservation(document, observation);
}

// Adds one relationship observation into this build's pending entry for a counterpart, deduping the item
// text across every entry of that counterpart (safety net for the sliced-render duplicate-judgment loss,
// ADR-012). Returns whether an item actually landed; a fully-deduped add leaves the memory untouched.
function applyRelationshipAdd(
  document: PersonaDocument,
  ctx: MergeApplyContext,
  counterpartRoleId: string,
  subsection: ProfileMergeSubsection,
  observation: ProfileCandidateObservationView
): boolean {
  const memory = document.relationshipMemories.find((entry) => entry.counterpartRoleId === counterpartRoleId);
  if (subsection === "knownFactsAboutCounterpart") {
    const fact = buildProfileFact(observation);
    if (memory !== undefined && relationshipFactExists(memory, fact)) {
      return false;
    }
    getOrCreatePendingEntry(document, ctx, counterpartRoleId).knownFactsAboutCounterpart.push(fact);
  } else {
    const key = subsection === "relationshipBoundaries" ? "relationshipBoundaries" : "interactionPatterns";
    const pattern = buildProfilePattern(observation);
    if (memory !== undefined && relationshipPatternExists(memory, key, pattern)) {
      return false;
    }
    getOrCreatePendingEntry(document, ctx, counterpartRoleId)[key].push(pattern);
  }
  ctx.touchedCounterparts.add(counterpartRoleId);
  return true;
}

// Finds or creates this build's pending relationship entry for a counterpart. The entryId is derived
// deterministically from run id + counterpart (replay reproduces the same document hash); importOrdinal
// is the previous document's max ordinal for that counterpart + 1 (a pure function of the previous
// document, never the save-time commit number). A brand-new counterpart gets its memory created here.
function getOrCreatePendingEntry(document: PersonaDocument, ctx: MergeApplyContext, counterpartRoleId: string): RelationshipMemoryEntry {
  const entryId = pendingEntryId(ctx.runId, counterpartRoleId);
  const existingMemory = document.relationshipMemories.find((memory) => memory.counterpartRoleId === counterpartRoleId);
  if (existingMemory !== undefined) {
    const existingEntry = existingMemory.entries.find((entry) => entry.entryId === entryId);
    if (existingEntry !== undefined) {
      return existingEntry;
    }
    const entry = newPendingEntry(entryId, ctx, counterpartRoleId);
    existingMemory.entries.push(entry);
    return entry;
  }
  const entry = newPendingEntry(entryId, ctx, counterpartRoleId);
  document.relationshipMemories.push({ counterpartRoleId, currentSummary: PENDING_ENTRY_PLACEHOLDER, entries: [entry] });
  return entry;
}

// Builds an empty pending relationship entry with its deterministic id, ordinal, and source manifest.
function newPendingEntry(entryId: string, ctx: MergeApplyContext, counterpartRoleId: string): RelationshipMemoryEntry {
  return {
    entryId,
    importOrdinal: importOrdinalForCounterpart(ctx.previousDocument, counterpartRoleId),
    sourceDocumentIds: [...ctx.sourceDocumentIds],
    summary: PENDING_ENTRY_PLACEHOLDER,
    knownFactsAboutCounterpart: [],
    interactionPatterns: [],
    relationshipBoundaries: []
  };
}

// Finalizes this build's pending relationship entries: composes each pending entry's deterministic
// summary and the counterpart's currentSummary, and marks relationship_memory changed. Only counterparts
// that received at least one add (touchedCounterparts) are touched — a counterpart with zero landed adds
// keeps its memory byte-identical, preserving completed_no_delta semantics.
export function finalizeRelationshipEntries(document: PersonaDocument, ctx: MergeApplyContext, changedSections: Set<ProfileSection>): void {
  for (const counterpartRoleId of ctx.touchedCounterparts) {
    const memory = document.relationshipMemories.find((entry) => entry.counterpartRoleId === counterpartRoleId);
    if (memory === undefined) {
      continue;
    }
    const pending = memory.entries.find((entry) => entry.entryId === pendingEntryId(ctx.runId, counterpartRoleId));
    if (pending === undefined) {
      continue;
    }
    const facts = pending.knownFactsAboutCounterpart.length;
    const patterns = pending.interactionPatterns.length;
    const boundaries = pending.relationshipBoundaries.length;
    pending.summary = `本次构建新增 ${facts} 条事实、${patterns} 条互动模式、${boundaries} 条边界。`;
    memory.currentSummary = `${pending.summary}（累计 ${memory.entries.length} 段构建记录）`;
    changedSections.add("relationship_memory");
  }
}

// Applies a topic-memory observation into a deterministic topic bucket (append-only tier).
function applyTopicObservation(document: PersonaDocument, observation: ProfileCandidateObservationView): boolean {
  const topicKey = extractTopicKey(observation);
  const existing = document.topicMemories.find((memory) => memory.topicKey === topicKey);
  const pattern = buildProfilePattern(observation);
  if (existing === undefined) {
    document.topicMemories.push({
      topicKey,
      normalizedTopic: topicKey,
      summary: "1 verified topic pattern.",
      stanceOrPreference: [pattern],
      ongoingThreads: []
    });
    return true;
  }
  if (!appendUniquePattern(existing.stanceOrPreference, pattern)) {
    return false;
  }
  existing.summary = `${existing.stanceOrPreference.length} verified topic pattern(s).`;
  return true;
}

interface SubsectionContainer {
  facts?: ProfileFact[];
  patterns?: ProfilePattern[];
  refreshBucketSummary?: () => void;
}

// Resolves the concrete array (and bucket refresh) a non-relationship add decision writes into.
function resolveSubsectionContainer(
  document: PersonaDocument,
  decision: ProfileMergeDecision,
  observation: ProfileCandidateObservationView
): SubsectionContainer | undefined {
  const subsection = decision.subsection;
  if (subsection === "identityFacts") {
    return { facts: document.roleProfile.identityFacts };
  }
  if (subsection === "valuesAndMotivations") {
    return { patterns: document.roleProfile.valuesAndMotivations };
  }
  if (subsection === "preferencesAndBoundaries") {
    return { patterns: document.roleProfile.preferencesAndBoundaries };
  }
  if (subsection === "tonePatterns") {
    return { patterns: document.dialogueStyleProfile.tonePatterns };
  }
  if (subsection === "expressionPatterns") {
    return { patterns: document.dialogueStyleProfile.expressionPatterns };
  }
  if (subsection === "repairAndBoundaryPatterns") {
    return { patterns: document.dialogueStyleProfile.repairAndBoundaryPatterns };
  }
  if (subsection === "goalPatterns") {
    return { patterns: document.decisionActionProfile.goalPatterns };
  }
  if (subsection === "tradeoffPatterns") {
    return { patterns: document.decisionActionProfile.tradeoffPatterns };
  }
  if (subsection === "riskAndEvidencePatterns") {
    return { patterns: document.decisionActionProfile.riskAndEvidencePatterns };
  }

  // stanceOrPreference / ongoingThreads (topic). Relationship subsections never reach here.
  const topicKey = decision.topicKeyHint === undefined ? extractTopicKey(observation) : normalizeTopicKey(decision.topicKeyHint);
  const memory = findOrCreateTopicMemory(document, topicKey);
  const refreshBucketSummary = () => {
    const count = memory.stanceOrPreference.length + memory.ongoingThreads.length;
    memory.summary = `${count} verified topic pattern(s).`;
  };
  return { patterns: subsection === "stanceOrPreference" ? memory.stanceOrPreference : memory.ongoingThreads, refreshBucketSummary };
}

// Finds or creates the topic memory bucket for a normalized topic key.
function findOrCreateTopicMemory(document: PersonaDocument, topicKey: string) {
  const existing = document.topicMemories.find((memory) => memory.topicKey === topicKey);
  if (existing !== undefined) {
    return existing;
  }
  const created = {
    topicKey,
    normalizedTopic: topicKey,
    summary: "1 verified topic pattern.",
    stanceOrPreference: [] as ProfilePattern[],
    ongoingThreads: [] as ProfilePattern[]
  };
  document.topicMemories.push(created);
  return created;
}

// Finds one existing fact or pattern by stable id inside the observation's section, scanning every
// relationship entry (item ids are observationRecordId-hash derived and unique across entries) and
// returning the owning entryId for the old-entry-never-rewritten guard.
function findDocumentItem(document: PersonaDocument, section: ProfileSection, targetItemId: string | undefined): FoundDocumentItem | undefined {
  if (targetItemId === undefined) {
    return undefined;
  }
  if (section === "relationship_memory") {
    for (const memory of document.relationshipMemories) {
      for (const entry of memory.entries) {
        const fact = entry.knownFactsAboutCounterpart.find((item) => item.factId === targetItemId);
        if (fact !== undefined) {
          return { kind: "fact", fact, entryId: entry.entryId };
        }
        const pattern = [...entry.interactionPatterns, ...entry.relationshipBoundaries].find((item) => item.patternId === targetItemId);
        if (pattern !== undefined) {
          return { kind: "pattern", pattern, entryId: entry.entryId };
        }
      }
    }
    return undefined;
  }

  const factLists: ProfileFact[][] = [];
  const patternLists: ProfilePattern[][] = [];
  if (section === "role_profile") {
    factLists.push(document.roleProfile.identityFacts);
    patternLists.push(document.roleProfile.valuesAndMotivations, document.roleProfile.preferencesAndBoundaries);
  } else if (section === "dialogue_style") {
    patternLists.push(
      document.dialogueStyleProfile.tonePatterns,
      document.dialogueStyleProfile.expressionPatterns,
      document.dialogueStyleProfile.repairAndBoundaryPatterns
    );
  } else if (section === "decision_action") {
    patternLists.push(
      document.decisionActionProfile.goalPatterns,
      document.decisionActionProfile.tradeoffPatterns,
      document.decisionActionProfile.riskAndEvidencePatterns
    );
  } else {
    for (const memory of document.topicMemories) {
      patternLists.push(memory.stanceOrPreference, memory.ongoingThreads);
    }
  }

  for (const facts of factLists) {
    const fact = facts.find((item) => item.factId === targetItemId);
    if (fact !== undefined) {
      return { kind: "fact", fact };
    }
  }
  for (const patterns of patternLists) {
    const pattern = patterns.find((item) => item.patternId === targetItemId);
    if (pattern !== undefined) {
      return { kind: "pattern", pattern };
    }
  }
  return undefined;
}

// Resolves the directed relationship counterpart from verified evidence or accepted scope hints.
export function resolveRelationshipCounterpartRoleId(
  document: PersonaDocument,
  observation: ProfileCandidateObservationView,
  counterpartCandidates: ProfileMergeCounterpartCandidate[],
  warnings: string[]
): string | undefined {
  const evidenceRoleId = observation.verification.evidenceRefs.find(
    (evidence) => evidence.speakerRoleId !== undefined && evidence.speakerRoleId !== document.targetRoleId
  )?.speakerRoleId;
  if (evidenceRoleId !== undefined) {
    return evidenceRoleId;
  }

  const scopeHint = parseRecord(observation.scope.scopeHint);
  const counterpartLabel = typeof scopeHint.counterpartSpeakerLabel === "string" ? scopeHint.counterpartSpeakerLabel.trim() : "";
  if (counterpartLabel.length === 0) {
    warnings.push(`relationship observation ${observation.observationRecordId} skipped without context counterpart hint`);
    return undefined;
  }

  const normalizedCounterpartLabel = normalizeForMatch(counterpartLabel);
  const matches = counterpartCandidates.filter((candidate) =>
    candidate.labels.some((label) => normalizeForMatch(label) === normalizedCounterpartLabel)
  );
  const roleIds = uniqueStrings(matches.map((candidate) => candidate.roleId));
  if (roleIds.length === 1) {
    return roleIds[0];
  }

  const reason = roleIds.length === 0 ? "unresolved" : "ambiguous";
  warnings.push(`relationship observation ${observation.observationRecordId} skipped with ${reason} counterpart hint '${counterpartLabel}'`);
  return undefined;
}

// Builds a stable fact row from one verified observation.
function buildProfileFact(observation: ProfileCandidateObservationView): ProfileFact {
  return {
    factId: `profile_fact_${hashId(observation.observationRecordId)}`,
    statement: observation.claim,
    sourceSummary: summarizeEvidence(observation)
  };
}

// Builds a stable pattern row from one verified observation.
function buildProfilePattern(observation: ProfileCandidateObservationView): ProfilePattern {
  return {
    patternId: `profile_pattern_${hashId(observation.observationRecordId)}`,
    summary: observation.claim,
    examples: uniqueStrings(observation.verification.evidenceRefs.map((evidence) => evidence.quote)).slice(0, 3)
  };
}

// Summarizes verified evidence without treating raw provider text as product truth.
function summarizeEvidence(observation: ProfileCandidateObservationView): string {
  const quotes = uniqueStrings(observation.verification.evidenceRefs.map((evidence) => evidence.quote)).slice(0, 3);
  return quotes.length === 0 ? "Verified by backend policy." : `Verified by ${quotes.length} evidence quote(s): ${quotes.join(" | ")}`;
}

// Reports whether a fact with the same id or normalized text already exists in any entry of a counterpart.
function relationshipFactExists(memory: RelationshipMemory, fact: ProfileFact): boolean {
  const normalized = normalizeDedupeText(fact.statement);
  return memory.entries.some((entry) =>
    entry.knownFactsAboutCounterpart.some((item) => item.factId === fact.factId || normalizeDedupeText(item.statement) === normalized)
  );
}

// Reports whether a pattern with the same id or normalized summary already exists in that subsection of
// any entry of a counterpart.
function relationshipPatternExists(memory: RelationshipMemory, key: "interactionPatterns" | "relationshipBoundaries", pattern: ProfilePattern): boolean {
  const normalized = normalizeDedupeText(pattern.summary);
  return memory.entries.some((entry) =>
    entry[key].some((item) => item.patternId === pattern.patternId || normalizeDedupeText(item.summary) === normalized)
  );
}

// Appends one fact when neither its id nor its normalized text already exists; returns whether it landed.
function appendUniqueFact(items: ProfileFact[], item: ProfileFact): boolean {
  const normalized = normalizeDedupeText(item.statement);
  if (items.some((existing) => existing.factId === item.factId || normalizeDedupeText(existing.statement) === normalized)) {
    return false;
  }
  items.push(item);
  return true;
}

// Appends one pattern when neither its id nor its normalized summary already exists; returns whether it landed.
function appendUniquePattern(items: ProfilePattern[], item: ProfilePattern): boolean {
  const normalized = normalizeDedupeText(item.summary);
  if (items.some((existing) => existing.patternId === item.patternId || normalizeDedupeText(existing.summary) === normalized)) {
    return false;
  }
  items.push(item);
  return true;
}

// Merges incoming example quotes into an existing bounded example list, deduping by normalized text.
function mergeExamples(existing: string[] | undefined, incoming: string[]): string[] {
  const result = [...(existing ?? [])];
  for (const quote of incoming) {
    if (quote.length === 0) {
      continue;
    }
    const normalized = normalizeDedupeText(quote);
    if (!result.some((value) => normalizeDedupeText(value) === normalized)) {
      result.push(quote);
    }
  }
  return result.slice(0, 3);
}

// Reports whether a decision counts toward its section's per-build revision cap.
function isCappedRevision(section: ProfileSection, decision: ProfileMergeDecision): boolean {
  if (section === "role_profile") {
    return decision.action === "conflict_replace" || (decision.action === "merge_into" && decision.revisedSummary !== undefined);
  }
  if (section === "dialogue_style" || section === "decision_action") {
    return decision.action === "conflict_replace";
  }
  return false;
}

// Returns the per-build revision cap for a capped section.
function capLimitFor(section: "role_profile" | "dialogue_style" | "decision_action"): number {
  if (section === "role_profile") {
    return mergePolicyCaps.roleProfileMaxRevisionsPerBuild;
  }
  if (section === "dialogue_style") {
    return mergePolicyCaps.dialogueStyleMaxConflictRevisionsPerBuild;
  }
  return mergePolicyCaps.decisionActionMaxConflictRevisionsPerBuild;
}

// Computes the previous document's max import ordinal for a counterpart + 1 (1 when it has no entries).
function importOrdinalForCounterpart(previousDocument: PersonaDocument | undefined, counterpartRoleId: string): number {
  if (previousDocument === undefined) {
    return 1;
  }
  const memory = previousDocument.relationshipMemories.find((entry) => entry.counterpartRoleId === counterpartRoleId);
  if (memory === undefined) {
    return 1;
  }
  return memory.entries.reduce((max, entry) => Math.max(max, entry.importOrdinal), 0) + 1;
}

// Builds this build's deterministic pending relationship entry id for a counterpart.
function pendingEntryId(runId: string, counterpartRoleId: string): string {
  return `relationship_entry_${hashId(`${runId}:${counterpartRoleId}`)}`;
}

// Extracts a stable topic key from backend-owned observation scope.
export function extractTopicKey(observation: ProfileCandidateObservationView): string {
  const scopeHint = parseRecord(observation.scope.scopeHint);
  const topicLabel = typeof scopeHint.topicLabel === "string" ? scopeHint.topicLabel.trim() : "";
  return topicLabel.length === 0 ? `topic_${hashId(observation.claim).slice(0, 12)}` : normalizeTopicKey(topicLabel);
}

// Returns a normalized lowercase topic key.
export function normalizeTopicKey(value: string): string {
  return value.trim().replace(/\s+/g, "_").toLowerCase();
}

// Normalizes role labels for deterministic counterpart matching.
function normalizeForMatch(value: string): string {
  return value.trim().replace(/\s+/g, "").toLowerCase();
}

// Normalizes text for deterministic dedup (NFC, trim, collapse whitespace, lower-case).
function normalizeDedupeText(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
}

// Normalizes model-authored text before it enters hashed document content.
export function normalizeMergeText(value: string): string {
  return value.trim().replace(/\s+/gu, " ");
}

// Returns unique non-empty strings while preserving source order.
export function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}

// Parses a record-like value for nested scope metadata.
export function parseRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

// Builds a compact deterministic id suffix.
export function hashId(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}
