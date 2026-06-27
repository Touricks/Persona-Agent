import { describe, expect, it } from "vitest";

import {
  coreWindowOutputSchema,
  decisionWindowOutputSchema,
  dialogueWindowOutputSchema,
  personaAnswerProviderOutputSchema,
  relationshipWindowOutputSchema,
  topicWindowOutputSchema
} from "@persona-agent/contracts";

const forbiddenObservationFields = ["confidence", "stability", "timeScope", "subjectPersonId", "status", "id"];

describe("provider output forbidden fields", () => {
  it.each([
    ["core", coreWindowOutputSchema, "valueObservations", "core_motivation"],
    ["dialogue", dialogueWindowOutputSchema, "dialoguePatterns", "directness"],
    ["decision", decisionWindowOutputSchema, "decisionPatterns", "risk_handling"],
    ["relationship", relationshipWindowOutputSchema, "relationshipPatterns", "trust"],
    ["topic", topicWindowOutputSchema, "topicPatterns", "preference"]
  ] as const)("rejects forbidden generated fields for %s", (_domain, schema, bucket, key) => {
    for (const field of forbiddenObservationFields) {
      expect(() =>
        schema.parse({
          status: "ok",
          [bucket]: {
            [key]: [
              {
                claim: "Observed behavior.",
                evidence: [{ messageId: "msg_contract", quote: "Observed behavior" }],
                [field]: "not allowed"
              }
            ]
          }
        })
      ).toThrow();
    }
  });

  it("rejects unknown top-level provider dimensions", () => {
    expect(() =>
      coreWindowOutputSchema.parse({
        status: "ok",
        freeDimension: []
      })
    ).toThrow();
  });

  it("rejects provider-owned fields in Persona-grounded answer output", () => {
    for (const field of ["confidence", "stability", "timeScope", "subjectPersonId", "status", "id"]) {
      expect(() =>
        personaAnswerProviderOutputSchema.parse({
          answer: "Answer from commit evidence.",
          boundaryNotes: ["Bounded answer."],
          [field]: "not allowed"
        })
      ).toThrow();
    }
  });
});
