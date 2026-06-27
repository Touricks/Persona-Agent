import { describe, expect, it } from "vitest";

import {
  candidateObservationSchema,
  coreWindowOutputSchema,
  decisionWindowOutputSchema,
  dialogueWindowOutputSchema
} from "@persona-agent/contracts";

describe("v8 provider contracts", () => {
  it("rejects provider-owned fields on CandidateObservation", () => {
    for (const forbiddenField of ["id", "workspaceId", "subjectPersonId", "domain", "dimension", "windowId", "sourceDocumentId", "confidence", "stability", "timeScope", "status", "createdAt"]) {
      const parsed = candidateObservationSchema.safeParse({
        claim: "The speaker asks to verify source evidence first.",
        evidence: [{ messageId: "msg_contract", quote: "先确认需求" }],
        [forbiddenField]: "provider-owned"
      });

      expect(parsed.success).toBe(false);
    }
  });

  it("uses fixed domain schema paths instead of free dimensions", () => {
    expect(
      coreWindowOutputSchema.parse({
        status: "ok",
        valueObservations: {
          truth_integrity_norm: [
            {
              claim: "The speaker asks to verify source evidence first.",
              evidence: [{ messageId: "msg_contract", quote: "确认需求" }]
            }
          ]
        }
      })
    ).toMatchObject({
      status: "ok"
    });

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
          unsupported_key: []
        }
      }).success
    ).toBe(false);
  });
});
