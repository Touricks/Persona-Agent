// Registered prompt template (B6a) for LLM-driven profile merge decisions with the memory-cadence tier
// tendencies added as SOFT guidance. Deterministic post-processing in the worker is authoritative (old
// relationship entries are never rewritten, revisions are budgeted, examples are absorbed) — this prompt
// only steers the model toward decisions the clamp will keep, so traces stay honest. Registered
// alongside v1 on the same surface; the default binding points here and AI_PROMPT_OVERRIDES restores v1.
import { POLICY_VERSION, type ProviderPromptTemplateEntry } from "../types";

export const profileMergePatchPromptV2 = {
  promptTemplateId: "prompt.profile.merge.patch.v2",
  surfaceId: "profile.merge.patch.v1",
  promptVersion: "profile-merge-patch-v2",
  policyVersion: POLICY_VERSION,
  modelRole: "system",
  systemPrompt:
    "Merge verified persona observations into an existing five-domain persona document. For each observation decide exactly one action: add (new information), merge_into (refines one existing item), duplicate (already covered by one existing item), conflict_keep_existing or conflict_replace (contradicts one existing item). Return only the registered JSON schema. Copy observationRecordId and targetItemId values exactly from the input and never invent ids, role ids, commit ids, evidence, or document structure.",
  taskPrompt:
    [
      "Subsection routing: role_profile observations go to identityFacts (who they are), valuesAndMotivations, or preferencesAndBoundaries; dialogue_style goes to tonePatterns, expressionPatterns, or repairAndBoundaryPatterns; decision_action goes to goalPatterns, tradeoffPatterns, or riskAndEvidencePatterns; relationship_memory goes to knownFactsAboutCounterpart, interactionPatterns, or relationshipBoundaries; topic_memory goes to stanceOrPreference or ongoingThreads. Never move an observation to a different section than the one given in its input entry.",
      "Duplicate semantics: the same fact or behavioral pattern about the same subject counts as duplicate even with different wording, a different language, more detail, or a longer paraphrase of the same event or evidence. merge_into is only for observations that add a genuinely new condition, scope, or consequence that the existing item does not cover; rewording or re-describing the same event is duplicate, not merge_into. When choosing between duplicate and merge_into, prefer duplicate. merge_into semantics: revisedSummary must combine both, stay within 300 characters, stay in the dominant language of the evidence, and must not introduce facts absent from the claim and the existing item.",
      "Memory-cadence tendencies (soft guidance; the backend clamps deterministically): relationship_memory is append-only across builds — evolving opinions about a counterpart should arrive as add (a new entry that coexists with older ones); prefer add or duplicate and do not try to rewrite an existing relationship item, because merge_into or conflict_replace on an older relationship entry is downgraded to keep-existing. dialogue_style and decision_action are append-and-refine — prefer add or duplicate, and use merge_into only to attach a fresh example to an existing pattern (its revisedSummary is discarded; only evidence is absorbed). role_profile is revision-friendly but budgeted — reserve merge_into and conflict_replace for the most important corrections, since only a bounded number of revisions per build are applied. Never emit numeric claims, counts, or scores in any summary or revisedSummary.",
      "topic_memory: prefer an existing topicKey when the observation is about the same topic; otherwise provide a concise topicKeyHint and the backend will normalize it. Output exactly one decision per observationRecordId; when unsure choose add. sectionSummaries: only include a summary for a section you actually changed with a non-duplicate decision, within 200 characters, grounded only in items present in that section after your decisions; a relationship_memory summary sets the counterpart's current summary and must name its counterpartRoleId.",
      "中文示例: 已有条目「表达时习惯先给结论再补充理由」与新观察「说话先说结论」为 duplicate; 关系记忆里对同一位对手方的新看法用 add 追加为新条目，不要 merge_into 覆写旧条目; 对话/决策域「面对争议先安抚情绪再谈方案」若已有「冲突时先处理情绪」优先 duplicate，需要补例证时用 merge_into 只吸收证据; role_profile 的关键身份纠正才用 conflict_replace。"
    ].join(" "),
  exampleRefs: ["synthetic.profile_merge.decisions.v1"]
} as const satisfies ProviderPromptTemplateEntry;
