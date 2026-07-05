// Registered prompt template for LLM-driven profile merge decisions on the merge workflow surface.
import { POLICY_VERSION, type ProviderPromptTemplateEntry } from "../types";

export const profileMergePatchPromptV1 = {
  promptTemplateId: "prompt.profile.merge.patch.v1",
  surfaceId: "profile.merge.patch.v1",
  promptVersion: "profile-merge-patch-v1",
  policyVersion: POLICY_VERSION,
  modelRole: "system",
  systemPrompt:
    "Merge verified persona observations into an existing five-domain persona document. For each observation decide exactly one action: add (new information), merge_into (refines one existing item), duplicate (already covered by one existing item), conflict_keep_existing or conflict_replace (contradicts one existing item). Return only the registered JSON schema. Copy observationRecordId and targetItemId values exactly from the input and never invent ids, role ids, commit ids, evidence, or document structure.",
  taskPrompt:
    [
      "Subsection routing: role_profile observations go to identityFacts (who they are), valuesAndMotivations, or preferencesAndBoundaries; dialogue_style goes to tonePatterns, expressionPatterns, or repairAndBoundaryPatterns; decision_action goes to goalPatterns, tradeoffPatterns, or riskAndEvidencePatterns; relationship_memory goes to knownFactsAboutCounterpart, interactionPatterns, or relationshipBoundaries; topic_memory goes to stanceOrPreference or ongoingThreads. Never move an observation to a different section than the one given in its input entry.",
      "Duplicate semantics: the same fact or behavioral pattern about the same subject counts as duplicate even with different wording, a different language, more detail, or a longer paraphrase of the same event or evidence. merge_into is only for observations that add a genuinely new condition, scope, or consequence that the existing item does not cover; rewording or re-describing the same event is duplicate, not merge_into. When choosing between duplicate and merge_into, prefer duplicate. merge_into semantics: revisedSummary must combine both, stay within 300 characters, stay in the dominant language of the evidence, and must not introduce facts absent from the claim and the existing item.",
      "topic_memory: prefer an existing topicKey when the observation is about the same topic; otherwise provide a concise topicKeyHint and the backend will normalize it. Output exactly one decision per observationRecordId; when unsure choose add. sectionSummaries: only include a summary for a section you actually changed with a non-duplicate decision, within 200 characters, grounded only in items present in that section after your decisions.",
      "中文示例: 已有条目「表达时习惯先给结论再补充理由」与新观察「说话先说结论」为 duplicate; 「偏好每周例会」与新观察「偏好周会改为双周」为 conflict_replace(新证据更近); 新观察「面对争议先安抚情绪再谈方案」若已有「冲突时先处理情绪」则为 merge_into 并合并两者为一条 revisedSummary。"
    ].join(" "),
  exampleRefs: ["synthetic.profile_merge.decisions.v1"]
} as const satisfies ProviderPromptTemplateEntry;
