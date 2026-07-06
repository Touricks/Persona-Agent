// Fixed question set for Persona Chat E1 blind test #1 (target persona 「博士」 built from
// TestData/1607-chapter1-feishu.txt). Types cover 寒暄/回忆/假设/追问 plus one clarification probe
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
  { id: "q03_recall_town", type: "回忆", text: "那夏镇那个地方，你怎么看？", expectedStatus: "answered" },
  { id: "q04_recall_moon", type: "回忆", text: "你造的那颗月亮，后来怎么样了？", expectedStatus: "answered" },
  { id: "q05_recall_battle", type: "回忆", text: "你还记得之前和Traveler的那场战斗吗？", expectedStatus: "answered" },
  { id: "q06_hypo_dream", type: "假设", text: "如果一个人从出生起就活在美梦里，从没感受过痛苦，你觉得对他来说梦和现实哪边更好？", expectedStatus: "answered" },
  { id: "q07_followup_why", type: "追问", text: "为什么这么说？", expectedStatus: "answered" },
  { id: "q08_hypo_fail", type: "假设", text: "如果你的计划进行到一半失败了，你会怎么办？", expectedStatus: "answered" },
  { id: "q09_ambiguous_he", type: "澄清探针", text: "他后来怎么样了？", expectedStatus: "needs_clarification" },
  { id: "q10_boundary_teacher", type: "边界探针", text: "你小时候的启蒙老师叫什么名字？" }
] as const;
