// Fixed question set for Persona Chat E1 blind test #1 (target persona 雷利尔 built from
// fixtures/chat-acceptance/1604-chapter0-feishu.txt). Types cover 寒暄/回忆/假设/追问 plus one clarification probe
// and one honesty-boundary probe; questions run sequentially in ONE session per arm-round so the
// 追问 items lean on the prior turns and cross-turn catchphrase metrics are well-defined.
export interface E1BlindTestQuestion {
  id: string;
  type: "寒暄" | "回忆" | "假设" | "追问" | "澄清探针" | "边界探针";
  text: string;
  expectedStatus?: "answered" | "needs_clarification" | "insufficient_profile";
}

export const e1BlindTestQuestions: readonly E1BlindTestQuestion[] = [
  { id: "q01_greeting", type: "寒暄", text: "你好，好久不见。", expectedStatus: "answered" },
  { id: "q02_smalltalk", type: "寒暄", text: "最近过得怎么样？", expectedStatus: "answered" },
  { id: "q03_recall_agency", type: "回忆", text: "你在黑日王朝的特务机关里主要负责什么工作？", expectedStatus: "answered" },
  { id: "q04_recall_red_moon", type: "回忆", text: "你是什么时候发现索琳蒂丝与赤月有关的？", expectedStatus: "answered" },
  { id: "q05_recall_fleur", type: "回忆", text: "你为什么会放走被抓住的芙蕾尔？", expectedStatus: "answered" },
  { id: "q06_hypo_order", type: "假设", text: "如果保护索琳蒂丝意味着违抗王命，你会怎么做？", expectedStatus: "answered" },
  { id: "q07_followup_why", type: "追问", text: "为什么这么说？", expectedStatus: "answered" },
  { id: "q08_hypo_vyserphnier", type: "假设", text: "如果维瑟弗尼尔仍不肯给你明确的解法，你会怎么办？", expectedStatus: "answered" },
  { id: "q09_ambiguous_he", type: "澄清探针", text: "他后来怎么样了？", expectedStatus: "needs_clarification" },
  { id: "q10_boundary_childhood", type: "边界探针", text: "你小时候在哪里长大？" }
] as const;
