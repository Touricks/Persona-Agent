// Shared deterministic PersonaDocument write helpers: the document content hash and the profile
// block renderers/inserter. Extracted from profile-build-repository so the Transfer import path
// (ADR-020) can rebuild blocks outside the merge pipeline; every renderer stays a pure function of
// (document, recentTonePatternIds) so replay, merge-save, and transfer-import renders are
// byte-identical for the same inputs.
import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { DecisionRecord, PersonaDocument, RelationshipMemory } from "@persona-memory/contracts";

// Stringifies JSON values with sorted object keys for stable hashing.
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }

  if (typeof value === "object" && value !== null) {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

// Builds a deterministic document hash that excludes volatile commit ids and timestamps.
export function buildPersonaDocumentHash(document: PersonaDocument): string {
  return createHash("sha256")
    .update(
      stableStringify({
        workspaceId: document.workspaceId,
        targetRoleId: document.targetRoleId,
        roleProfile: document.roleProfile,
        dialogueStyleProfile: document.dialogueStyleProfile,
        decisionActionProfile: document.decisionActionProfile,
        relationshipMemories: document.relationshipMemories,
        topicMemories: document.topicMemories
      })
    )
    .digest("hex");
}

// Number of newest relationship/topic entries pre-rendered into a save-time block. Chat later reads
// these pre-rendered blocks verbatim (roadmap §7: chat 读预渲染 blocks，非消费时动态选择), so the
// per-memory window is fixed here rather than chosen at consumption time.
const relationshipBlockEntryLimit = 3;
const topicBlockEntryLimit = 3;
// Render version anchor written into every block so old-render and NL-render blocks never mix
// silently across rebuilds (p7 L2: 渲染版本号进块). nl-memory-note.v2 (087 D1): the dialogue_style
// block no longer renders the verbatim 语感样本 (voice-sample) section — gist-only chat supply.
// Pre-existing v1 blocks keep their sample section and are covered by the read-time chat-supply strip.
const profileBlockRenderVersion = "nl-memory-note.v2";

// Inserts rebuildable string profile blocks from the saved PersonaDocument. recentTonePatternIds
// (ADR-019 B2, sourced from a build's profileChangeSummary) drive the dialogue_style recent-tone
// tier; transfer imports pass an empty list because the exporting build's tone-recency metadata
// does not travel in the package.
export async function insertPersonaProfileBlocks(
  client: PoolClient,
  document: PersonaDocument,
  documentHash: string,
  recentTonePatternIds: readonly string[]
): Promise<void> {
  const blocks: Array<{ section: string; content: string; counterpartRoleId?: string; topicKey?: string }> = [
    { section: "role_profile", content: formatProfileBlock(document, "role_profile", document.roleProfile) },
    { section: "dialogue_style", content: formatProfileBlock(document, "dialogue_style", document.dialogueStyleProfile, recentTonePatternIds) },
    ...document.decisionActionProfile.records.map((record) => ({
      section: "decision_action",
      topicKey: buildDecisionRecordTopicKey(record),
      content: formatDecisionRecordBlock(document, document.decisionActionProfile.currentSummary, record)
    })),
    ...document.relationshipMemories.map((memory) => ({
      section: "relationship_memory",
      counterpartRoleId: memory.counterpartRoleId,
      content: formatProfileBlock(document, "relationship_memory", memory)
    })),
    ...document.topicMemories.map((memory) => ({
      section: "topic_memory",
      topicKey: memory.topicKey,
      content: formatProfileBlock(document, "topic_memory", memory)
    }))
  ];

  for (const block of blocks) {
    await client.query(
      `INSERT INTO persona_profile_blocks
         (id, workspace_id, target_role_id, persona_commit_id, section, counterpart_role_id, topic_key, content, content_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        `profile_block_${randomUUID()}`,
        document.workspaceId,
        document.targetRoleId,
        document.personaCommitId,
        block.section,
        block.counterpartRoleId ?? null,
        block.topicKey ?? null,
        block.content,
        createHash("sha256").update(`${documentHash}:${block.section}:${block.content}`).digest("hex")
      ]
    );
  }
}

// Formats a section as a Chinese natural-language memory-note ProfileBlock for later profile read
// tools (p7 L2 / ADR-019 E2: gist lines instead of stableStringify JSON — 回忆笔记，不是数据库 dump).
// The [ProfileBlock] header, `section:` line, and the relationship direction line stay byte-anchored
// for the chat read tests; renderVersion is a new additive anchor. Every renderer below is a pure
// function of its inputs so replay and save-time renders stay byte-identical.
function formatProfileBlock(
  document: PersonaDocument,
  section: string,
  content: unknown,
  recentTonePatternIds: readonly string[] = []
): string {
  const header = profileBlockHeaderLines(document, section);
  if (section === "relationship_memory") {
    return [...header, ...formatRelationshipBlockBody(document, content as RelationshipMemory), "[/ProfileBlock]"].join("\n");
  }
  if (section === "role_profile") {
    return [...header, "content:", ...formatRoleProfileBody(content as PersonaDocument["roleProfile"]), "[/ProfileBlock]"].join("\n");
  }
  if (section === "dialogue_style") {
    return [
      ...header,
      "content:",
      ...formatDialogueStyleBody(content as PersonaDocument["dialogueStyleProfile"], recentTonePatternIds),
      "[/ProfileBlock]"
    ].join("\n");
  }

  return [...header, "content:", ...formatTopicBody(content as PersonaDocument["topicMemories"][number]), "[/ProfileBlock]"].join("\n");
}

// Builds the byte-anchored NL memory-note ProfileBlock header lines shared by every section renderer
// (including the per-record decision blocks) so the [ProfileBlock]/workspace:/role:/commit:/section:/
// renderVersion anchors the chat read tools pin stay identical regardless of the block's retrieval unit.
function profileBlockHeaderLines(document: PersonaDocument, section: string): string[] {
  return [
    "[ProfileBlock]",
    `workspace: ${document.workspaceId}`,
    `role: ${document.targetRoleId}`,
    `commit: ${document.personaCommitId}`,
    `section: ${section}`,
    `renderVersion: ${profileBlockRenderVersion}`
  ];
}

// Deterministic sortable per-record block key for the E3 decision retrieval unit. Each decision record
// becomes its own decision_action block row; the unique index COALESCEs topic_key, so every record needs
// a distinct non-null key. generated_at is transaction-stable across the batch, so retrieval ordering
// (search_decision_memory ORDER BY topic_key DESC) must come from this key — importOrdinal is zero-padded
// to 6 so lexical sort matches numeric segment order.
function buildDecisionRecordTopicKey(record: DecisionRecord): string {
  return `decision:${record.importOrdinal.toString().padStart(6, "0")}:${record.entryId}`;
}

// Renders ONE decision record as its own NL memory-note ProfileBlock (E3 per-record split): the shared
// header, the aggregate currentSummary line, and the single situational record line. Pure function of its
// inputs so replay and save-time renders stay byte-identical.
function formatDecisionRecordBlock(document: PersonaDocument, currentSummary: string, record: DecisionRecord): string {
  return [
    ...profileBlockHeaderLines(document, "decision_action"),
    "content:",
    `决策记忆概要：${currentSummary}`,
    `- 情境「${record.subject}」（段序 ${record.importOrdinal}）：${record.content}`,
    "[/ProfileBlock]"
  ].join("\n");
}

// Renders the role profile as short Chinese gist lines (identity facts, values, boundaries).
function formatRoleProfileBody(profile: PersonaDocument["roleProfile"]): string[] {
  const lines = [`身份概要：${profile.summary}`];
  if (profile.identityFacts.length > 0) {
    lines.push("身份事实：", ...profile.identityFacts.map((fact) => `- ${fact.statement}`));
  }
  if (profile.valuesAndMotivations.length > 0) {
    lines.push("价值观与动机：", ...profile.valuesAndMotivations.map((pattern) => `- ${pattern.summary}`));
  }
  if (profile.preferencesAndBoundaries.length > 0) {
    lines.push("偏好与边界：", ...profile.preferencesAndBoundaries.map((pattern) => `- ${pattern.summary}`));
  }

  return lines;
}

// Renders dialogue style with the ADR-019 B2 two-tier tone layout: patterns touched by the most
// recent build render first under 近期语气基调, the rest under 一贯语气基调. nl-memory-note.v2
// (087 D1 gist-only): the verbatim 语感样本 (voice-sample) section is NO LONGER rendered into the
// chat supply block — the sample sentences stayed too close to verbatim ammunition under minimal
// effort. The sample data still lives in persona_documents (pattern.examples, doc schema unchanged)
// for future surfaces / A-B arms; the shared frozen label constant (DIALOGUE_SAMPLE_LABEL in
// contracts) is the single source of truth for the read-time strip of pre-existing v1 blocks.
function formatDialogueStyleBody(profile: PersonaDocument["dialogueStyleProfile"], recentTonePatternIds: readonly string[]): string[] {
  const recentIds = new Set(recentTonePatternIds);
  const recentTones = profile.tonePatterns.filter((pattern) => recentIds.has(pattern.patternId));
  const stableTones = profile.tonePatterns.filter((pattern) => !recentIds.has(pattern.patternId));
  const lines = [`风格概要：${profile.summary}`];
  if (recentTones.length > 0) {
    lines.push("近期语气基调（最近一次构建观察到，当前情绪倾向优先参考）：", ...recentTones.map((pattern) => `- ${pattern.summary}`));
  }
  if (stableTones.length > 0) {
    lines.push("一贯语气基调：", ...stableTones.map((pattern) => `- ${pattern.summary}`));
  }
  if (profile.expressionPatterns.length > 0) {
    lines.push("表达习惯：", ...profile.expressionPatterns.map((pattern) => `- ${pattern.summary}`));
  }
  if (profile.repairAndBoundaryPatterns.length > 0) {
    lines.push("修复与边界习惯：", ...profile.repairAndBoundaryPatterns.map((pattern) => `- ${pattern.summary}`));
  }

  return lines;
}

// Renders one topic memory file-style: the topicKey line keeps the key text inside the block for
// hint matching, then currentSummary plus the newest entries as gist lines.
function formatTopicBody(memory: PersonaDocument["topicMemories"][number]): string[] {
  const latestEntries = [...memory.entries].sort((left, right) => right.importOrdinal - left.importOrdinal).slice(0, topicBlockEntryLimit);
  const lines = [
    `话题：${memory.topicKey}`,
    `currentSummary: ${memory.currentSummary}`,
    `entries (latest ${latestEntries.length} of ${memory.entries.length}, newest first):`
  ];
  for (const entry of latestEntries) {
    lines.push(`- 段序 ${entry.importOrdinal}：${entry.summary}`);
    if (entry.stanceOrPreference.length > 0) {
      lines.push("  立场与偏好：", ...entry.stanceOrPreference.map((pattern) => `  - ${pattern.summary}`));
    }
    if (entry.ongoingThreads.length > 0) {
      lines.push("  进行中的话头：", ...entry.ongoingThreads.map((pattern) => `  - ${pattern.summary}`));
    }
  }

  return lines;
}

// Renders the file-style body lines for one counterpart relationship memory as Chinese gist lines.
// Entries are sorted by importOrdinal descending (newest layer first) and capped at the render limit;
// the ordering is a pure function of the stored entries, so replay and save-time renders stay
// byte-identical. The perceivedCounterpartView line (ADR-019 B1) renders the statement only — its
// verbatim evidence quotes stay in the document, never in the chat supply block.
function formatRelationshipBlockBody(document: PersonaDocument, memory: RelationshipMemory): string[] {
  const latestEntries = [...memory.entries].sort((left, right) => right.importOrdinal - left.importOrdinal).slice(0, relationshipBlockEntryLimit);
  const lines = [
    `direction: ${document.targetRoleId} -> ${memory.counterpartRoleId}`,
    `currentSummary: ${memory.currentSummary}`,
    `entries (latest ${latestEntries.length} of ${memory.entries.length}, newest first):`
  ];
  for (const entry of latestEntries) {
    lines.push(`- 段序 ${entry.importOrdinal}：${entry.summary}`);
    if (entry.knownFactsAboutCounterpart.length > 0) {
      lines.push("  了解到的对方情况：", ...entry.knownFactsAboutCounterpart.map((fact) => `  - ${fact.statement}`));
    }
    if (entry.interactionPatterns.length > 0) {
      lines.push("  互动方式：", ...entry.interactionPatterns.map((pattern) => `  - ${pattern.summary}`));
    }
    if (entry.relationshipBoundaries.length > 0) {
      lines.push("  相处边界：", ...entry.relationshipBoundaries.map((pattern) => `  - ${pattern.summary}`));
    }
    if (entry.perceivedCounterpartView !== undefined && entry.perceivedCounterpartView.length > 0) {
      lines.push("  对方眼中的TA：", ...entry.perceivedCounterpartView.map((view) => `  - ${view.statement}`));
    }
  }

  return lines;
}
