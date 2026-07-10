// PersonaDocument and five-domain profile DTO schemas for PersonaMemory v10.
// B6a: relationship memory is file-style — append-only per-build `entries[]` per counterpart
// (paper characters/<who> analog; one entry per build, layered by import order). Old entries are
// never rewritten; opinion evolution lives as new entries coexisting with old ones.
// ADR-019 v12: topic memories adopt the same file-style layering (topicKey → currentSummary +
// append-only per-build entries, merge key = normalizedTopic); the decision domain becomes a flat
// append-only record list (subject-labelled situational records, NO per-key merge); relationship
// entries gain the optional perceivedCounterpartView subfield (counterpart's view of the target,
// only ever written with direct textual evidence).
import { z } from "zod";
import { idStringSchema, strictContractObject } from "./core";

// Persisted document version fingerprint. Bumped by the ADR-019 v12 breaking change (topic
// append-layering + flat decision records + perceivedCounterpartView). persona-document.v11 rows
// were wiped pre-launch by migration 0008 — no compatibility shim, same discipline as 0007.
export const personaDocumentVersion = "persona-document.v12";

export const profileFactSchema = strictContractObject({
  factId: idStringSchema,
  statement: z.string().min(1),
  sourceSummary: z.string().min(1).optional()
});

export const profilePatternSchema = strictContractObject({
  patternId: idStringSchema,
  summary: z.string().min(1),
  examples: z.array(z.string().min(1)).optional(),
  limits: z.array(z.string().min(1)).optional()
});

export const roleProfileSchema = strictContractObject({
  summary: z.string().min(1),
  identityFacts: z.array(profileFactSchema),
  valuesAndMotivations: z.array(profilePatternSchema),
  preferencesAndBoundaries: z.array(profilePatternSchema)
});

export const dialogueStyleProfileSchema = strictContractObject({
  summary: z.string().min(1),
  tonePatterns: z.array(profilePatternSchema),
  expressionPatterns: z.array(profilePatternSchema),
  repairAndBoundaryPatterns: z.array(profilePatternSchema)
});

// One append-only situational decision record (ADR-019 Addendum A2: flat list, general.jsonl
// analog). entryId is deterministically derived from the accepted observation record id;
// importOrdinal is the per-build segment number (previous document's max ordinal + 1, shared by
// every record appended in one build) so replay reproduces the same document hash. subject is the
// situation label the record is grouped/searched by; content is the record body text.
export const decisionRecordSchema = strictContractObject({
  entryId: idStringSchema,
  importOrdinal: z.number().int().positive(),
  sourceDocumentIds: z.array(idStringSchema),
  subject: z.string().min(1),
  summary: z.string().min(1),
  content: z.string().min(1)
});

// v12 decision domain: a flat append-only record list with a deterministic aggregate summary. The
// export keeps the decisionActionProfile field/DTO name for column and gate-metadata continuity,
// but there is no per-key merge — later builds only append records with a higher importOrdinal.
export const decisionActionProfileSchema = strictContractObject({
  currentSummary: z.string().min(1),
  records: z.array(decisionRecordSchema)
});

// One append-only relationship entry produced by one build. entryId is deterministically derived
// from profileBuildRunId + counterpartRoleId (replay reproduces the same document hash);
// importOrdinal = previousDocument's max ordinal for the counterpart + 1 (pure function of the
// previous document — commitNumber is assigned at save time and therefore unusable, roadmap §7).
// summary is deterministically composed by the merge applicator, never model-authored, so the
// deterministic_fallback and llm paths stay structurally identical.
// One "how the counterpart sees the target" item (ADR-019 Addendum B1). Written ONLY when the
// source text directly evidences the counterpart's view; every item carries verbatim evidence
// quotes (evidenceRefs) — weak inference without direct evidence must never reach the document.
export const perceivedCounterpartViewSchema = strictContractObject({
  viewId: idStringSchema,
  statement: z.string().min(1),
  evidenceRefs: z
    .array(
      strictContractObject({
        messageId: z.string().min(1),
        quote: z.string().min(1)
      })
    )
    .min(1)
});

export const relationshipMemoryEntrySchema = strictContractObject({
  entryId: idStringSchema,
  importOrdinal: z.number().int().positive(),
  sourceDocumentIds: z.array(idStringSchema),
  summary: z.string().min(1),
  knownFactsAboutCounterpart: z.array(profileFactSchema),
  interactionPatterns: z.array(profilePatternSchema),
  relationshipBoundaries: z.array(profilePatternSchema),
  perceivedCounterpartView: z.array(perceivedCounterpartViewSchema).optional()
});

// File-style per-counterpart relationship memory: currentSummary is derived deterministically from
// the newest entry plus an entry-count tail note (a model sectionSummary may optionally override it
// through the changed-section guard); entries are append-only and never rewritten by later builds.
export const relationshipMemorySchema = strictContractObject({
  counterpartRoleId: idStringSchema,
  currentSummary: z.string().min(1),
  entries: z.array(relationshipMemoryEntrySchema).min(1)
});

// One append-only topic entry produced by one build, mirroring relationshipMemoryEntrySchema
// (B6a machinery parameterized for topics; entryId derives from run id + normalizedTopic).
export const topicMemoryEntrySchema = strictContractObject({
  entryId: idStringSchema,
  importOrdinal: z.number().int().positive(),
  sourceDocumentIds: z.array(idStringSchema),
  summary: z.string().min(1),
  stanceOrPreference: z.array(profilePatternSchema),
  ongoingThreads: z.array(profilePatternSchema)
});

// v12 file-style per-topic memory (others/<thing> analog): topicKey → currentSummary + append-only
// entries. The merge key is normalizedTopic; serialization stays an ordered array for hash
// determinism (ADR-019 Decision #3 — "Map" is the semantic model, not the wire format).
export const topicMemorySchema = strictContractObject({
  topicKey: z.string().min(1),
  normalizedTopic: z.string().min(1),
  currentSummary: z.string().min(1),
  entries: z.array(topicMemoryEntrySchema).min(1)
});

export const personaDocumentSchema = strictContractObject({
  workspaceId: idStringSchema,
  targetRoleId: idStringSchema,
  personaCommitId: idStringSchema,
  roleProfile: roleProfileSchema,
  dialogueStyleProfile: dialogueStyleProfileSchema,
  decisionActionProfile: decisionActionProfileSchema,
  relationshipMemories: z.array(relationshipMemorySchema),
  topicMemories: z.array(topicMemorySchema)
});

export type ProfileFact = z.infer<typeof profileFactSchema>;
export type ProfilePattern = z.infer<typeof profilePatternSchema>;
export type RoleProfile = z.infer<typeof roleProfileSchema>;
export type DialogueStyleProfile = z.infer<typeof dialogueStyleProfileSchema>;
export type DecisionRecord = z.infer<typeof decisionRecordSchema>;
export type DecisionActionProfile = z.infer<typeof decisionActionProfileSchema>;
export type PerceivedCounterpartView = z.infer<typeof perceivedCounterpartViewSchema>;
export type RelationshipMemoryEntry = z.infer<typeof relationshipMemoryEntrySchema>;
export type RelationshipMemory = z.infer<typeof relationshipMemorySchema>;
export type TopicMemoryEntry = z.infer<typeof topicMemoryEntrySchema>;
export type TopicMemory = z.infer<typeof topicMemorySchema>;
export type PersonaDocument = z.infer<typeof personaDocumentSchema>;

// Frozen label line that historical nl-memory-note.v1 dialogue_style ProfileBlocks used to prefix
// the verbatim 语感样本 (voice-sample) section. Single source of truth (087 §4/W2.3) shared by the
// chat-supply strip (deepagent-runtime reads existing v1 blocks and removes this section, D1
// gist-only) and the db render tests (nl-memory-note.v2 no longer emits it). Frozen because
// existing persona_profile_blocks rows still carry this exact text — the strip pins against it.
export const DIALOGUE_SAMPLE_LABEL = "语感样本——模仿其节奏与用词习惯，禁止逐字照搬：";

