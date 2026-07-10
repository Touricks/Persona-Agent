// Pure per-section Profile Build merge functions (roadmap p3 §7 B6a; ADR-019 v12): the RAG-seam
// render/apply pair plus the memory-cadence tier rules and deterministic text-level dedup. This module
// owns the section-scoped merge mechanics (relationship AND topic file-style pending entries, the flat
// append-only decision record list, dialogue example absorption, role_profile capped revisions) so the
// service file keeps only the document-level orchestration (changedSections aggregation, model section
// summaries, hash, sort). It carries no stateful store objects — the PersonaDocument passed in is the
// single truth carrier and is mutated in place; transient build state (caps, touched counterparts/
// topics/records, warnings) lives on a plain context value threaded through, never a parallel store.
import { createHash } from "node:crypto";
import type {
  DecisionRecord,
  PersonaDocument,
  ProfileCandidateObservationView,
  ProfileFact,
  ProfileMergeDecision,
  ProfileMergeSubsection,
  ProfilePattern,
  ProfileSection,
  RelationshipMemory,
  RelationshipMemoryEntry,
  TopicMemory,
  TopicMemoryEntry
} from "@persona-memory/contracts";
import type { ProfileMergeCounterpartCandidate, ProfileMergeTargetInput } from "@persona-memory/db";

// Per-build merge-cadence caps (roadmap §7 tier rules, ADR-019 v12). role_profile counts merge_into +
// conflict_replace applied revisions; dialogue_style counts only conflict_replace writable revisions
// (merge_into there only absorbs examples and never counts). decision_action joined the append-only
// tier in v12 (writable actions are downgraded like relationship/topic), so it has no cap anymore.
// Over-cap revisions are deterministically downgraded to conflict_keep_existing (a no-op read) — never
// to add, which would keep the conflict text as a new item. Degraded decisions never count.
export const mergePolicyCaps = {
  roleProfileMaxRevisionsPerBuild: 5,
  dialogueStyleMaxConflictRevisionsPerBuild: 3
} as const;

// Maps each model subsection to the five-domain section that owns it (ADR-019 v12 shape).
export const mergeSubsectionSections: Record<ProfileMergeSubsection, ProfileSection> = {
  identityFacts: "role_profile",
  valuesAndMotivations: "role_profile",
  preferencesAndBoundaries: "role_profile",
  tonePatterns: "dialogue_style",
  expressionPatterns: "dialogue_style",
  repairAndBoundaryPatterns: "dialogue_style",
  decisionRecords: "decision_action",
  knownFactsAboutCounterpart: "relationship_memory",
  interactionPatterns: "relationship_memory",
  relationshipBoundaries: "relationship_memory",
  perceivedCounterpartView: "relationship_memory",
  stanceOrPreference: "topic_memory",
  ongoingThreads: "topic_memory"
};

// Newest relationship entries rendered per scope-hit counterpart (file-style layered read window).
const RELATIONSHIP_RENDER_ENTRIES = 3;
// Newest topic entries rendered per scope-hit topic (same layered read window as relationship).
const TOPIC_RENDER_ENTRIES = 3;
// Newest decision records rendered for the model (flat list tail; duplicate judgment window).
const DECISION_RENDER_RECORDS = 10;
// Longest claim prefix used as the deterministic decision subject fallback.
const DECISION_SUBJECT_FALLBACK_LENGTH = 24;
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

// Per-section applied-revision counters for cap enforcement (only the two capped sections in v12).
export interface MergeCapCounters {
  role_profile: number;
  dialogue_style: number;
}

// Transient per-build merge-apply state threaded through the section applicators. Not a document store:
// the PersonaDocument stays the single truth carrier; this only holds build-scoped bookkeeping.
// touchedTopics keys are normalized topic keys; touchedTonePatternIds feed the ADR-019 B2 "recent tone"
// NL-render tier through profileChangeSummary (zero document-schema change).
export interface MergeApplyContext {
  runId: string;
  sourceDocumentIds: readonly string[];
  previousDocument?: PersonaDocument;
  counterpartCandidates: ProfileMergeCounterpartCandidate[];
  caps: MergeCapCounters;
  touchedCounterparts: Set<string>;
  touchedTopics: Set<string>;
  touchedDecisionRecordIds: Set<string>;
  touchedTonePatternIds: Set<string>;
  warnings: string[];
}

// Scope derived from this build's observations, limiting which relationship/topic sections render in full.
export interface MergeRenderScope {
  counterpartRoleIds: readonly string[];
  topicKeys: readonly string[];
}

type FoundDocumentItem =
  | { kind: "fact"; fact: ProfileFact; entryId?: string }
  | { kind: "pattern"; pattern: ProfilePattern; entryId?: string }
  | { kind: "decisionRecord"; record: DecisionRecord; entryId: string };

// Builds the transient merge-apply context from one target's merge input and any pre-computed warnings.
export function createMergeApplyContext(targetInput: ProfileMergeTargetInput, initialWarnings: string[]): MergeApplyContext {
  return {
    runId: targetInput.run.id,
    sourceDocumentIds: targetInput.run.sourceDocumentIds,
    ...(targetInput.previousDocument === undefined ? {} : { previousDocument: targetInput.previousDocument }),
    counterpartCandidates: targetInput.counterpartCandidates,
    caps: { role_profile: 0, dialogue_style: 0 },
    touchedCounterparts: new Set<string>(),
    touchedTopics: new Set<string>(),
    touchedDecisionRecordIds: new Set<string>(),
    touchedTonePatternIds: new Set<string>(),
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
    // Flat append-only list: render the currentSummary plus the newest records so the model can judge
    // duplicates against the recent tail without re-reading the whole history.
    const latest = document.decisionActionProfile.records.slice(-DECISION_RENDER_RECORDS);
    return {
      currentSummary: document.decisionActionProfile.currentSummary,
      records: latest.map((record) => ({
        itemId: record.entryId,
        importOrdinal: record.importOrdinal,
        subject: record.subject,
        text: record.content
      }))
    };
  }
  if (section === "relationship_memory") {
    return document.relationshipMemories.map((memory) => renderRelationshipMemoryForModel(memory, scope));
  }
  return document.topicMemories.map((memory) => renderTopicMemoryForModel(memory, scope));
}

// Renders one topic memory: index line for non-scope topics; currentSummary plus the latest N entries
// (with item ids the model may reference) for scope-hit topics — mirrors the relationship render.
function renderTopicMemoryForModel(memory: TopicMemory, scope: MergeRenderScope): Record<string, unknown> {
  const base = { topicKey: memory.topicKey, normalizedTopic: memory.normalizedTopic, currentSummary: memory.currentSummary };
  if (!scope.topicKeys.includes(memory.normalizedTopic)) {
    return { topicKey: memory.topicKey, normalizedTopic: memory.normalizedTopic };
  }
  const latest = memory.entries.slice(-TOPIC_RENDER_ENTRIES);
  return {
    ...base,
    entries: latest.map((entry) => ({
      entryId: entry.entryId,
      importOrdinal: entry.importOrdinal,
      stanceOrPreference: entry.stanceOrPreference.map(renderPatternForModel),
      ongoingThreads: entry.ongoingThreads.map(renderPatternForModel)
    }))
  };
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

  // Append-only iron rule (v12: relationship, topic, AND decision): old entries/records are never
  // rewritten. A writable action targeting an existing item there deterministically downgrades to
  // conflict_keep_existing (evolution must arrive as a NEW entry/record via add, coexisting with old).
  if (section === "relationship_memory" || section === "topic_memory" || section === "decision_action") {
    ctx.warnings.push(
      `${section} writable decision for observation ${observation.observationRecordId} downgraded to conflict_keep_existing: old entry ${target.entryId ?? "unknown"} is never rewritten (旧 entry 永不改写)`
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
  const cappedSection = section === "role_profile" || section === "dialogue_style" ? section : undefined;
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
      trackTouchedTonePattern(ctx, decision.subsection, target);
    }
    return outcome;
  }

  const outcome = applyWritableRevision(section, target, input, decision);
  if (outcome === "changed") {
    trackTouchedTonePattern(ctx, decision.subsection, target);
  }
  return outcome;
}

// Records a tone pattern touched by this build (add or revision) for the ADR-019 B2 recent-tone tier.
function trackTouchedTonePattern(ctx: MergeApplyContext, subsection: ProfileMergeSubsection, target: FoundDocumentItem): void {
  if (subsection === "tonePatterns" && target.kind === "pattern") {
    ctx.touchedTonePatternIds.add(target.pattern.patternId);
  }
}

// Applies an add decision: relationship and topic adds accumulate into this build's pending entry
// (text-deduped across all entries); decision adds append one flat record; role/dialogue adds append
// into the routed subsection (id + text deduped).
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
  if (section === "decision_action") {
    return applyDecisionRecordAdd(document, ctx, observation) ? "changed" : "unchanged";
  }
  if (section === "topic_memory") {
    const topicKey = decision.topicKeyHint === undefined ? extractTopicKey(observation) : normalizeTopicKey(decision.topicKeyHint);
    const subsection = decision.subsection === "ongoingThreads" ? "ongoingThreads" : "stanceOrPreference";
    return applyTopicAdd(document, ctx, topicKey, subsection, observation) ? "changed" : "unchanged";
  }

  const container = resolveSubsectionContainer(document, decision);
  if (container === undefined) {
    ctx.warnings.push(`merge decision degraded for observation ${observation.observationRecordId}: subsection container could not be resolved`);
    return "degraded";
  }
  const pattern = buildProfilePattern(observation);
  const appended =
    container.facts !== undefined ? appendUniqueFact(container.facts, buildProfileFact(observation)) : appendUniquePattern(container.patterns ?? [], pattern);
  if (appended) {
    if (decision.subsection === "tonePatterns") {
      ctx.touchedTonePatternIds.add(pattern.patternId);
    }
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

  // Decision records never take writable revisions (append-only tier downgrades upstream); this
  // guard only narrows the type for the fact/pattern tiers below.
  if (target.kind === "decisionRecord") {
    return "unchanged";
  }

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
    const pattern = buildProfilePattern(observation);
    if (appendUniquePattern(document.dialogueStyleProfile.tonePatterns, pattern)) {
      ctx.touchedTonePatternIds.add(pattern.patternId);
      return true;
    }
    return false;
  }
  if (section === "decision_action") {
    return applyDecisionRecordAdd(document, ctx, observation);
  }
  if (section === "relationship_memory") {
    const counterpartRoleId =
      input.counterpartRoleId ?? resolveRelationshipCounterpartRoleId(document, observation, ctx.counterpartCandidates, ctx.warnings);
    if (counterpartRoleId === undefined) {
      return false;
    }
    return applyRelationshipAdd(document, ctx, counterpartRoleId, "interactionPatterns", observation);
  }
  return applyTopicAdd(document, ctx, extractTopicKey(observation), "stanceOrPreference", observation);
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
  let landed = false;
  if (subsection === "knownFactsAboutCounterpart") {
    const fact = buildProfileFact(observation);
    if (memory === undefined || !relationshipFactExists(memory, fact)) {
      getOrCreatePendingEntry(document, ctx, counterpartRoleId).knownFactsAboutCounterpart.push(fact);
      landed = true;
    }
  } else if (subsection === "perceivedCounterpartView") {
    // View-primary observations: without an evidenced statement the add degrades to a plain
    // interaction-pattern add so no unevidenced view ever enters the document (ADR-019 B1).
    if (buildPerceivedCounterpartView(observation) === undefined) {
      ctx.warnings.push(
        `perceivedCounterpartView add for observation ${observation.observationRecordId} rerouted to interactionPatterns: no counterpart-view statement with direct evidence`
      );
      return applyRelationshipAdd(document, ctx, counterpartRoleId, "interactionPatterns", observation);
    }
  } else {
    const key = subsection === "relationshipBoundaries" ? "relationshipBoundaries" : "interactionPatterns";
    const pattern = buildProfilePattern(observation);
    if (memory === undefined || !relationshipPatternExists(memory, key, pattern)) {
      getOrCreatePendingEntry(document, ctx, counterpartRoleId)[key].push(pattern);
      landed = true;
    }
  }

  // ADR-019 B1: the counterpart-view statement rides along on the observation regardless of which
  // subsection the model routed it to — attach it (deduped across entries) whenever it carries
  // direct evidence, so a view never depends on the model picking the dedicated subsection.
  const view = buildPerceivedCounterpartView(observation);
  if (view !== undefined) {
    const currentMemory = document.relationshipMemories.find((entry) => entry.counterpartRoleId === counterpartRoleId);
    if (currentMemory === undefined || !relationshipViewExists(currentMemory, view)) {
      const entry = getOrCreatePendingEntry(document, ctx, counterpartRoleId);
      entry.perceivedCounterpartView = [...(entry.perceivedCounterpartView ?? []), view];
      landed = true;
    }
  }

  if (landed) {
    ctx.touchedCounterparts.add(counterpartRoleId);
  }
  return landed;
}

// Builds one perceived-counterpart-view item from an observation that carries the model statement and
// verified evidence quotes; returns undefined when the evidence discipline is not met.
function buildPerceivedCounterpartView(
  observation: ProfileCandidateObservationView
): NonNullable<RelationshipMemoryEntry["perceivedCounterpartView"]>[number] | undefined {
  const statementRaw = parseRecord(observation.scope).perceivedCounterpartView;
  const statement = typeof statementRaw === "string" ? normalizeMergeText(statementRaw) : "";
  const evidenceRefs = observation.verification.evidenceRefs
    .filter((evidence) => evidence.quote.length > 0)
    .map((evidence) => ({ messageId: evidence.canonicalMessageId ?? evidence.sourceMessageId, quote: evidence.quote }));
  if (statement.length === 0 || evidenceRefs.length === 0) {
    return undefined;
  }

  return {
    viewId: `perceived_view_${hashId(observation.observationRecordId)}`,
    statement,
    evidenceRefs
  };
}

// Reports whether an equivalent counterpart-view statement already exists in any entry of a counterpart.
function relationshipViewExists(
  memory: RelationshipMemory,
  view: NonNullable<RelationshipMemoryEntry["perceivedCounterpartView"]>[number]
): boolean {
  const normalized = normalizeDedupeText(view.statement);
  return memory.entries.some((entry) =>
    (entry.perceivedCounterpartView ?? []).some((item) => item.viewId === view.viewId || normalizeDedupeText(item.statement) === normalized)
  );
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

// Adds one topic observation into this build's pending topic entry (B6a machinery parameterized for
// topics; merge key = normalizedTopic), deduping the pattern text across every entry of that topic.
function applyTopicAdd(
  document: PersonaDocument,
  ctx: MergeApplyContext,
  topicKey: string,
  subsection: "stanceOrPreference" | "ongoingThreads",
  observation: ProfileCandidateObservationView
): boolean {
  const memory = document.topicMemories.find((entry) => entry.normalizedTopic === topicKey);
  const pattern = buildProfilePattern(observation);
  if (memory !== undefined && topicPatternExists(memory, subsection, pattern)) {
    return false;
  }
  getOrCreatePendingTopicEntry(document, ctx, topicKey)[subsection].push(pattern);
  ctx.touchedTopics.add(topicKey);
  return true;
}

// Finds or creates this build's pending topic entry for a normalized topic key. Mirrors the
// relationship pending-entry rules: deterministic entryId from run id + topic key, importOrdinal from
// the previous document, and a brand-new topic gets its memory created here.
function getOrCreatePendingTopicEntry(document: PersonaDocument, ctx: MergeApplyContext, topicKey: string): TopicMemoryEntry {
  const entryId = pendingTopicEntryId(ctx.runId, topicKey);
  const existingMemory = document.topicMemories.find((memory) => memory.normalizedTopic === topicKey);
  if (existingMemory !== undefined) {
    const existingEntry = existingMemory.entries.find((entry) => entry.entryId === entryId);
    if (existingEntry !== undefined) {
      return existingEntry;
    }
    const entry = newPendingTopicEntry(entryId, ctx, topicKey);
    existingMemory.entries.push(entry);
    return entry;
  }
  const entry = newPendingTopicEntry(entryId, ctx, topicKey);
  document.topicMemories.push({ topicKey, normalizedTopic: topicKey, currentSummary: PENDING_ENTRY_PLACEHOLDER, entries: [entry] });
  return entry;
}

// Builds an empty pending topic entry with its deterministic id, ordinal, and source manifest.
function newPendingTopicEntry(entryId: string, ctx: MergeApplyContext, topicKey: string): TopicMemoryEntry {
  return {
    entryId,
    importOrdinal: importOrdinalForTopic(ctx.previousDocument, topicKey),
    sourceDocumentIds: [...ctx.sourceDocumentIds],
    summary: PENDING_ENTRY_PLACEHOLDER,
    stanceOrPreference: [],
    ongoingThreads: []
  };
}

// Finalizes this build's pending topic entries, mirroring finalizeRelationshipEntries: deterministic
// per-entry summary plus the topic's currentSummary, only for topics that received at least one add.
export function finalizeTopicEntries(document: PersonaDocument, ctx: MergeApplyContext, changedSections: Set<ProfileSection>): void {
  for (const topicKey of ctx.touchedTopics) {
    const memory = document.topicMemories.find((entry) => entry.normalizedTopic === topicKey);
    if (memory === undefined) {
      continue;
    }
    const pending = memory.entries.find((entry) => entry.entryId === pendingTopicEntryId(ctx.runId, topicKey));
    if (pending === undefined) {
      continue;
    }
    const stances = pending.stanceOrPreference.length;
    const threads = pending.ongoingThreads.length;
    pending.summary = `本次构建新增 ${stances} 条立场偏好、${threads} 条进行中话题。`;
    memory.currentSummary = `${pending.summary}（累计 ${memory.entries.length} 段构建记录）`;
    changedSections.add("topic_memory");
  }
}

// Reports whether a pattern with the same id or normalized summary exists in that subsection of any
// entry of a topic memory.
function topicPatternExists(memory: TopicMemory, key: "stanceOrPreference" | "ongoingThreads", pattern: ProfilePattern): boolean {
  const normalized = normalizeDedupeText(pattern.summary);
  return memory.entries.some((entry) =>
    entry[key].some((item) => item.patternId === pattern.patternId || normalizeDedupeText(item.summary) === normalized)
  );
}

// Computes the previous document's max import ordinal for a topic + 1 (1 when it has no entries).
function importOrdinalForTopic(previousDocument: PersonaDocument | undefined, topicKey: string): number {
  if (previousDocument === undefined) {
    return 1;
  }
  const memory = previousDocument.topicMemories.find((entry) => entry.normalizedTopic === topicKey);
  if (memory === undefined) {
    return 1;
  }
  return memory.entries.reduce((max, entry) => Math.max(max, entry.importOrdinal), 0) + 1;
}

// Builds this build's deterministic pending topic entry id for a normalized topic key.
function pendingTopicEntryId(runId: string, topicKey: string): string {
  return `topic_entry_${hashId(`${runId}:${topicKey}`)}`;
}

// Appends one flat decision record from a verified observation (ADR-019 v12: no per-key merge). The
// record id derives from the observation record id, the ordinal is this build's shared segment number,
// and the subject label comes from the situation/topic scope hint with a deterministic claim-prefix
// fallback. Content-level dedup spans the whole record list.
function applyDecisionRecordAdd(document: PersonaDocument, ctx: MergeApplyContext, observation: ProfileCandidateObservationView): boolean {
  const record = buildDecisionRecord(ctx, observation);
  if (decisionRecordExists(document, record)) {
    return false;
  }
  document.decisionActionProfile.records.push(record);
  ctx.touchedDecisionRecordIds.add(record.entryId);
  return true;
}

// Builds one deterministic decision record from a verified observation.
function buildDecisionRecord(ctx: MergeApplyContext, observation: ProfileCandidateObservationView): DecisionRecord {
  const scopeHint = parseRecord(parseRecord(observation.scope).scopeHint);
  const situationLabel = typeof scopeHint.situationLabel === "string" ? scopeHint.situationLabel.trim() : "";
  const topicLabel = typeof scopeHint.topicLabel === "string" ? scopeHint.topicLabel.trim() : "";
  const claim = normalizeMergeText(observation.claim);
  const subject = situationLabel.length > 0 ? situationLabel : topicLabel.length > 0 ? topicLabel : claim.slice(0, DECISION_SUBJECT_FALLBACK_LENGTH);

  return {
    entryId: `decision_record_${hashId(observation.observationRecordId)}`,
    importOrdinal: importOrdinalForDecisions(ctx.previousDocument),
    sourceDocumentIds: [...ctx.sourceDocumentIds],
    subject,
    summary: firstSentence(claim),
    content: claim
  };
}

// Reports whether a decision record with the same id or normalized content already exists.
function decisionRecordExists(document: PersonaDocument, record: DecisionRecord): boolean {
  const normalized = normalizeDedupeText(record.content);
  return document.decisionActionProfile.records.some(
    (item) => item.entryId === record.entryId || normalizeDedupeText(item.content) === normalized
  );
}

// Computes this build's shared decision segment ordinal (previous document's max record ordinal + 1).
function importOrdinalForDecisions(previousDocument: PersonaDocument | undefined): number {
  if (previousDocument === undefined) {
    return 1;
  }
  return previousDocument.decisionActionProfile.records.reduce((max, record) => Math.max(max, record.importOrdinal), 0) + 1;
}

// Finalizes the decision domain summary after this build's appends (deterministic count text).
export function finalizeDecisionRecords(document: PersonaDocument, ctx: MergeApplyContext, changedSections: Set<ProfileSection>): void {
  if (ctx.touchedDecisionRecordIds.size === 0) {
    return;
  }
  document.decisionActionProfile.currentSummary = `本次构建新增 ${ctx.touchedDecisionRecordIds.size} 条决策记录（累计 ${document.decisionActionProfile.records.length} 条）。`;
  changedSections.add("decision_action");
}

// Returns the first sentence of a claim (deterministic short summary for one decision record).
function firstSentence(text: string): string {
  const match = /^[^。！？!?]*[。！？!?]?/u.exec(text);
  const sentence = (match?.[0] ?? text).trim();
  return sentence.length === 0 ? text : sentence;
}

interface SubsectionContainer {
  facts?: ProfileFact[];
  patterns?: ProfilePattern[];
}

// Resolves the concrete array a role_profile / dialogue_style add decision writes into (topic,
// decision, and relationship subsections are routed by applyAddDecision before this is reached).
function resolveSubsectionContainer(document: PersonaDocument, decision: ProfileMergeDecision): SubsectionContainer | undefined {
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
  return undefined;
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

  if (section === "decision_action") {
    const record = document.decisionActionProfile.records.find((item) => item.entryId === targetItemId);
    return record === undefined ? undefined : { kind: "decisionRecord", record, entryId: record.entryId };
  }
  if (section === "topic_memory") {
    for (const memory of document.topicMemories) {
      for (const entry of memory.entries) {
        const pattern = [...entry.stanceOrPreference, ...entry.ongoingThreads].find((item) => item.patternId === targetItemId);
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
  } else {
    patternLists.push(
      document.dialogueStyleProfile.tonePatterns,
      document.dialogueStyleProfile.expressionPatterns,
      document.dialogueStyleProfile.repairAndBoundaryPatterns
    );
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
    warnings.push(`relationship observation ${observation.observationRecordId} skipped without a counterpart scope hint`);
    return undefined;
  }

  const labelVariants = counterpartLabelVariants(counterpartLabel);
  const matches = counterpartCandidates.filter((candidate) =>
    candidate.labels.some((label) => labelVariants.includes(normalizeForMatch(label)))
  );
  // A role can never be its own relationship counterpart: in a dual-target build the label may resolve
  // to the document's own target role and the true counterpart, so drop self before uniqueness.
  const roleIds = uniqueStrings(matches.map((candidate) => candidate.roleId)).filter((roleId) => roleId !== document.targetRoleId);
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
  if (section === "dialogue_style") {
    return decision.action === "conflict_replace";
  }
  return false;
}

// Returns the per-build revision cap for a capped section.
function capLimitFor(section: "role_profile" | "dialogue_style"): number {
  return section === "role_profile" ? mergePolicyCaps.roleProfileMaxRevisionsPerBuild : mergePolicyCaps.dialogueStyleMaxConflictRevisionsPerBuild;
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

// Derives deterministic matchable variants from a model counterpart label: the full label plus the
// text before a trailing parenthetical alias and the alias itself, so hints like 玩家（旅行者）
// still resolve to the 玩家 role. Multi-name lists (A、B、C) intentionally produce no extra
// variants — multi-party observations stay unresolved by the ambiguity policy.
function counterpartLabelVariants(label: string): string[] {
  const variants = [label];
  const parenthetical = /^(.+?)[（(]([^）)]+)[）)]$/u.exec(label.trim());
  if (parenthetical !== null) {
    variants.push(parenthetical[1] as string, parenthetical[2] as string);
  }

  return variants.map((value) => normalizeForMatch(value)).filter((value) => value.length > 0);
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
