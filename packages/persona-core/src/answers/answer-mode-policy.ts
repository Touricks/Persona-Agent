import type { AnswerMode } from "@persona-agent/contracts";
import type { RetrievalResult } from "../retrieval/postgres-retrieval-policy.js";

export function chooseAnswerMode(retrieval: RetrievalResult): AnswerMode {
  if (retrieval.cards.length === 0 || retrieval.evidenceSpans.length === 0) {
    return "no_answer";
  }
  if (/weather|天气|股价|price|彩票|lottery/i.test(retrieval.questionText)) {
    return "no_answer";
  }
  if (/same|相同|direct|原话/i.test(retrieval.questionText)) {
    return "direct";
  }
  return "bounded";
}
