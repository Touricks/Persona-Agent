import { describe, expect, it } from "vitest";

import { answerEvidenceGapTable, answerTraceTable, personaAnswerTable, repositoryNames } from "@persona-agent/db";

describe("answer DB schema", () => {
  it("exposes answer trace, persona answer, evidence gap tables, and repository name", () => {
    expect(answerTraceTable[Symbol.for("drizzle:Name")]).toBe("answer_traces");
    expect(personaAnswerTable[Symbol.for("drizzle:Name")]).toBe("persona_answers");
    expect(answerEvidenceGapTable[Symbol.for("drizzle:Name")]).toBe("answer_evidence_gaps");
    expect(repositoryNames).toContain("answerRepository");
  });
});
