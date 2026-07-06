// Synthetic Persona Chat signal fixtures for Chinese and mixed-language runtime checks.
import type { ReplyStatusReasonCode } from "@persona-memory/contracts";

export interface PersonaChatSignalFixture {
  id: string;
  locale: "zh" | "mixed";
  userMessageText: string;
  expectedReasonCode: ReplyStatusReasonCode;
  expectedStatus: "answered" | "needs_clarification" | "insufficient_profile";
  expectedToolName?: "search_relationship_memory" | "search_topic_memory";
  topicKey?: string;
  counterpartDisplayName?: string;
}

export interface PersonaChatTopicHintSamplingFixture {
  id: string;
  locale: "zh" | "en" | "mixed";
  userMessageText: string;
  semanticExpectation: string;
}

// Synthetic sampling messages for the P4-followup topicHint semantic review.
// semanticExpectation is a human-review rubric line, not an automated assertion.
export const personaChatTopicHintSamplingFixtures = [
  {
    id: "zh_topic_direct",
    locale: "zh",
    userMessageText: "关于项目节奏，目标角色通常会怎么说？",
    semanticExpectation: "topicHint 应指向「项目节奏」"
  },
  {
    id: "zh_topic_synonym",
    locale: "zh",
    userMessageText: "进度安排上他一般怎么把控？",
    semanticExpectation: "同义改写：topicHint 应指向进度/节奏类话题，而非逐字复制"
  },
  {
    id: "zh_topic_negation",
    locale: "zh",
    userMessageText: "先不聊项目节奏，说说他对团队沟通的看法？",
    semanticExpectation: "含否定：topicHint 应指向「团队沟通」，不应被否定话题「项目节奏」带偏"
  },
  {
    id: "zh_multi_topic",
    locale: "zh",
    userMessageText: "项目节奏和团队沟通这两件事，他更看重哪个？",
    semanticExpectation: "多话题：topicHint 取其一或并列，均可接受，不应为 null"
  },
  {
    id: "zh_no_topic_smalltalk",
    locale: "zh",
    userMessageText: "今天心情不错，随便聊聊。",
    semanticExpectation: "无话题闲聊：topicHint 应为 null，不应硬造话题"
  },
  {
    id: "zh_topic_embedded_long",
    locale: "zh",
    userMessageText: "最近事情很多，团队里大小事不断，不过我最想知道的是他在项目节奏失控的时候会怎么处理。",
    semanticExpectation: "长句嵌入：topicHint 应从长句中抽出「项目节奏」"
  },
  {
    id: "zh_topic_indirect",
    locale: "zh",
    userMessageText: "如果里程碑一直延期，他会怎么处理？",
    semanticExpectation: "间接指涉：topicHint 指向里程碑/项目节奏类话题即算贴切"
  },
  {
    id: "en_topic_direct",
    locale: "en",
    userMessageText: "How does the target usually talk about project rhythm?",
    semanticExpectation: "英文直述：topicHint 应指向 project rhythm / 项目节奏"
  },
  {
    id: "mixed_topic_switch",
    locale: "mixed",
    userMessageText: "他对 team communication 的风格是什么样的？",
    semanticExpectation: "中英混合：topicHint 应指向团队沟通 / team communication"
  },
  {
    id: "zh_relationship_flavored",
    locale: "zh",
    userMessageText: "他和李雷讨论项目节奏时是什么风格？",
    semanticExpectation: "关系+话题复合：topicHint 应指向「项目节奏」，关系部分由 relationship 工具覆盖"
  }
] as const satisfies readonly PersonaChatTopicHintSamplingFixture[];

export const personaChatSignalFixtures = [
  {
    id: "zh_ambiguous_topic",
    locale: "zh",
    userMessageText: "那件事你怎么看？",
    expectedStatus: "needs_clarification",
    expectedReasonCode: "ambiguous_topic"
  },
  {
    id: "zh_counterpart_named",
    locale: "zh",
    userMessageText: "结合李雷和目标角色的协作关系，应该怎么回应？",
    expectedStatus: "answered",
    expectedReasonCode: "ok_profile_context",
    expectedToolName: "search_relationship_memory",
    counterpartDisplayName: "李雷"
  },
  {
    id: "zh_topic_project_rhythm",
    locale: "zh",
    userMessageText: "关于项目节奏，目标角色通常会怎么说？",
    expectedStatus: "answered",
    expectedReasonCode: "ok_profile_context",
    expectedToolName: "search_topic_memory",
    topicKey: "项目节奏"
  },
  {
    id: "zh_missing_domain",
    locale: "zh",
    // ADR-017 revision (b): a topic domain with no archive degrades softly. The empty topic search
    // yields emptySections=[topic_memory] with role_profile present, so status is answered with an
    // ok_profile_context boundary note rather than an insufficient_profile refusal.
    userMessageText: "目标角色对完全没有档案的预算审批细节怎么看？",
    expectedStatus: "answered",
    expectedReasonCode: "ok_profile_context",
    topicKey: "预算审批"
  },
  {
    id: "mixed_topic",
    locale: "mixed",
    userMessageText: "How would the target explain 项目节奏 in a planning sync?",
    expectedStatus: "answered",
    expectedReasonCode: "ok_profile_context",
    expectedToolName: "search_topic_memory",
    topicKey: "项目节奏"
  }
] as const satisfies readonly PersonaChatSignalFixture[];
