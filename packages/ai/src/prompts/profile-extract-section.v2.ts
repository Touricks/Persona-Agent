// Registered v2 system/task prompt for the per-section ProfileBuild extraction agent, plus the
// per-section guidance map. 093 de-scenario revision: v2 keeps the section-agnostic systemPrompt and
// taskPrompt byte-identical to v1 (ADR-012 §3 cache-prefix constraint — they MUST stay identical across
// all five per-section calls so the fan-out shares one token prefix), and ONLY hardens the role_profile
// and dialogue_style guidance so scene-bound behaviour is never generalised into stable persona traits
// (the 093 root cause R1: a scenario-locked "开场感谢候选人时间" leaking into general style/identity).
// The other three sections (decision_action, relationship_memory, topic_memory) are copied verbatim
// from v1. v1 is retired (active-versions.ts) but kept registered as an immutable historical artifact.
import { POLICY_VERSION, profileSectionValues, type ProviderPromptTemplateEntry } from "../types";

type ProfileSection = (typeof profileSectionValues)[number];

export const profileExtractSectionPromptV2 = {
  promptTemplateId: "prompt.profile.extract.section.v2",
  surfaceId: "profile.extract.section_signals.emit.v1",
  promptVersion: "profile-extract-section-v2",
  policyVersion: POLICY_VERSION,
  modelRole: "system",
  systemPrompt:
    "Operate ProfileBuild extraction as a per-section evidence agent over the shared canonical message payload provided at the start of the user input. Use only the registered extraction tools: call verify_section_candidates_dryrun to check draft candidates and call emit_profile_section_signals to record them. Never invent backend ids, role classes, confidence scores, or product truth, and never decide acceptance yourself. 仅依据提供的 build-scope 消息抽取，逐字回抄 messageId，不编造证据。",
  taskPrompt:
    "Extract candidate persona signals for the single section named in the appended section guidance, using source-local speaker labels and verbatim quotes. Every observation must cite at least one evidence pointer whose quote is copied exactly from an in-scope message and whose messageId is copied character-for-character from that message. Attribute only target-authored utterances to the target; counterpart or context-only utterances may be cited as counter/context but never as target authorship. If the section has no supporting evidence, emit noEvidence with a concrete reason instead of fabricating. Dry-run acceptance is not a final guarantee. 无证据即空出口，禁止编造。",
  exampleRefs: ["synthetic.profile_extract.section.v1"]
} as const satisfies ProviderPromptTemplateEntry;

// Per-section guidance appended by the worker at the END of the user input (ADR-012 §3). Each entry
// restates the section's extraction standard, brief positive/negative examples, the target-vs-context
// subject rule, verbatim messageId copying, and the empty-exit instruction. Keys are the five profile
// sections; text here is intentionally the ONLY section-specific content in the whole request. v2
// hardens role_profile and dialogue_style with the 093 de-scenario discipline; the other three keys are
// byte-identical to v1.
export const profileSectionGuidance: Readonly<Record<ProfileSection, string>> = {
  role_profile:
    "Section = role_profile (核心画像). Extract stable identity facts, values, motivations, and self-described traits of the TARGET role only. 只保留跨场景稳定的身份、价值观与动机；场景／流程性事实（面试流程安排、HR 后续跟进、岗位到岗时间等一次性场合信息）不是稳定身份事实，不得写入 identity facts。Positive: target says 我更看重长期主义 → values claim with that quote. Negative: a counterpart describing the target → not target authorship. Negative: 「面试结束后由 HR 同事推进后续招聘流程」→ 一次性场景流程安排，不是身份事实，禁止写入核心画像。Copy each messageId verbatim; keep claims narrow and quote-backed. 无稳定自述证据时 emit noEvidence 并写明具体理由，禁止编造。",
  dialogue_style:
    "Section = dialogue_style (表达风格). Extract HOW the TARGET speaks: tone, formality, hedging, emoji/code-switching, sentence shape — grounded in target-authored quotes. 风格必须对象中立、场景中立：只刻画这个人怎么说话（语气、节奏、用词与句式习惯），不刻画他在某个场景角色里对某类对象做什么。特定对话对象类别（候选人／客户／学生等）与场景流程动作（开场感谢对方参加、结尾给对方反馈、推进某流程）属于场景行为，不得泛化为一般表达风格；若某条风格证据来自场景强绑定行为，须改写为对象无关的表达（如「开场友善致意」而非「开场感谢候选人时间」），改写后若不再成立就走空出口。Positive: repeated 哈哈 + short clauses → informal, playful tone（对象与场景无关）. Negative: 「开场主动感谢候选人时间」→ 场景行为，非一般风格；同样不要从 counterpart 的消息反推风格。Copy each messageId verbatim. 风格证据不足时走空出口，不臆测。",
  decision_action:
    "Section = decision_action (决策与行动). Extract the TARGET's decision patterns, action commitments, and how they weigh options, tied to target-authored quotes. Positive: 我先跑个小实验再决定 → incremental, evidence-first decision style. Negative: a numeric claim like 每次都在24小时内决定 without a quote stating it → unsupported. Copy messageId verbatim; no invented counts/frequencies. 无证据即 noEvidence。",
  relationship_memory:
    "Section = relationship_memory (关系记忆). Extract the TARGET's stance, history, and interaction patterns toward a specific COUNTERPART. scopeHint.counterpartSpeakerLabel MUST be exactly ONE source speaker label copied verbatim from the payload speaker names — no aliases, no parentheses, no 、-joined name lists; when the target relates to several counterparts, emit one observation per counterpart. The subject is still the target's view — counterpart utterances are context/counter evidence, not target authorship. Positive: target says 和李雷合作我一般让他先定方案. Negative: attributing 李雷's words to the target. perceivedCounterpartView: only when the quoted text DIRECTLY shows how the counterpart sees the target (e.g. the counterpart's own words about the target, or the target quoting them) may you fill perceivedCounterpartView with that view statement, citing those verbatim quotes in evidencePointers; never infer the counterpart's view without direct textual evidence — 无直接证据禁止推断对方视角. Copy messageId verbatim. 无关系证据时空出口。",
  topic_memory:
    "Section = topic_memory (话题记忆). Extract the TARGET's positions, preferences, or recurring points on a specific TOPIC; name it via scopeHint.topicLabel including Chinese topic phrases. Positive: target repeatedly argues 排期要留 buffer under topic 项目节奏. Negative: a one-off mention with no stance, or a counterpart's topic opinion. Copy messageId verbatim; keep one topic per observation. 无话题立场证据时 emit noEvidence。"
};
