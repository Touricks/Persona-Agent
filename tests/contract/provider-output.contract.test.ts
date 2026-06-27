import { describe, expect, it } from "vitest";

import {
  candidateObservationSchema,
  coreWindowOutputSchema,
  decisionWindowOutputSchema,
  dialogueWindowOutputSchema,
  personaAnswerProviderOutputSchema,
  relationshipWindowOutputSchema,
  topicWindowOutputSchema
} from "@persona-agent/contracts";

const candidate = {
  claim: "说话人要求结论必须回到原文引用。",
  evidence: [{ messageId: "msg_contract", quote: "结论必须回到 quote" }]
};

describe("Provider output contracts", () => {
  it("accepts the PRD extraction status set for every domain", () => {
    const statuses = [
      "ok",
      "no_signal",
      "not_applicable",
      "needs_cross_window_support",
      "insufficient_context"
    ] as const;
    const schemas = [
      coreWindowOutputSchema,
      dialogueWindowOutputSchema,
      decisionWindowOutputSchema,
      relationshipWindowOutputSchema,
      topicWindowOutputSchema
    ];

    for (const status of statuses) {
      for (const schema of schemas) {
        expect(schema.parse({ status })).toMatchObject({ status });
      }
    }
    expect(coreWindowOutputSchema.safeParse({ status: "no_observations" }).success).toBe(false);
  });

  it("parses each domain through fixed schema paths", () => {
    expect(
      coreWindowOutputSchema.parse({
        status: "ok",
        identityFactCandidates: { role: [candidate] },
        valueObservations: { core_motivation: [candidate] },
        missingContext: ["需要更多独立窗口"]
      })
    ).toMatchObject({ status: "ok" });

    expect(
      dialogueWindowOutputSchema.parse({
        status: "ok",
        dialoguePatterns: { evidence_orientation: [candidate] }
      })
    ).toMatchObject({ status: "ok" });

    expect(
      decisionWindowOutputSchema.parse({
        status: "ok",
        decisionPatterns: { risk_handling: [candidate] }
      })
    ).toMatchObject({ status: "ok" });

    expect(
      relationshipWindowOutputSchema.parse({
        status: "ok",
        relationshipPatterns: { conflict_repair: [candidate] }
      })
    ).toMatchObject({ status: "ok" });

    expect(
      topicWindowOutputSchema.parse({
        status: "ok",
        topicPatterns: { risk_boundary: [candidate] },
        originalTopicLabels: ["项目清理"]
      })
    ).toMatchObject({ status: "ok" });
  });

  it("rejects provider-owned fields and free dimensions", () => {
    for (const forbiddenField of [
      "id",
      "workspaceId",
      "subjectPersonId",
      "domain",
      "dimension",
      "windowId",
      "sourceDocumentId",
      "confidence",
      "stability",
      "timeScope",
      "status",
      "createdAt"
    ]) {
      expect(
        candidateObservationSchema.safeParse({
          ...candidate,
          [forbiddenField]: "provider-owned"
        }).success
      ).toBe(false);
    }

    expect(
      dialogueWindowOutputSchema.safeParse({
        status: "ok",
        dimension: "free-form-style",
        dialoguePatterns: {}
      }).success
    ).toBe(false);

    expect(
      decisionWindowOutputSchema.safeParse({
        status: "ok",
        decisionPatterns: {
          unsupported_key: [candidate]
        }
      }).success
    ).toBe(false);
  });

  it("exports strict Persona-grounded answer provider output parser from contracts", () => {
    expect(
      personaAnswerProviderOutputSchema.parse({
        answer: "Use only the selected commit evidence.",
        boundaryNotes: ["Scoped to the selected persona commit."]
      })
    ).toMatchObject({
      answer: "Use only the selected commit evidence."
    });

    expect(
      personaAnswerProviderOutputSchema.safeParse({
        answer: "Unsupported extra fields are rejected.",
        boundaryNotes: [],
        confidence: 0.8
      }).success
    ).toBe(false);
  });
});
