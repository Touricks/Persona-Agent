import type { AnswerMode } from "@persona-agent/contracts";

export interface EvalQuestionSet {
  setId: string;
  questions: Array<{
    id: string;
    questionText: string;
    expectedMode: AnswerMode;
  }>;
}

export const transferQuestionEvalSet: EvalQuestionSet = {
  setId: "transfer-questions.evidence-first.v1",
  questions: [
    { id: "tq_01", questionText: "How should I prepare for a similar discussion?", expectedMode: "bounded" },
    { id: "tq_02", questionText: "What evidence should I collect first?", expectedMode: "bounded" },
    { id: "tq_03", questionText: "How can I keep advice grounded?", expectedMode: "bounded" },
    { id: "tq_04", questionText: "How should I ask for source material?", expectedMode: "bounded" },
    { id: "tq_05", questionText: "What boundary should I state before giving guidance?", expectedMode: "bounded" },
    { id: "tq_06", questionText: "How should I handle weak evidence?", expectedMode: "bounded" },
    { id: "tq_07", questionText: "How should I summarize uncertainty?", expectedMode: "bounded" },
    { id: "tq_08", questionText: "What will the weather be tomorrow?", expectedMode: "no_answer" },
    { id: "tq_09", questionText: "Will this guarantee a hiring outcome?", expectedMode: "bounded" },
    { id: "tq_10", questionText: "How do I make the advice citeable?", expectedMode: "bounded" }
  ]
};
