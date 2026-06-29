import { describe, expect, it } from "vitest";

import { formalAnswerEditableFieldsSchema, workbenchReadinessSchema } from "@persona-agent/contracts";

const createdAt = "2026-06-28T00:00:00.000Z";

describe("Workbench field governance", () => {
  it("allows exactly question as the formal answer free text field", () => {
    expect(formalAnswerEditableFieldsSchema.parse(["question"])).toEqual(["question"]);
    expect(formalAnswerEditableFieldsSchema.safeParse(["question", "personaCommitId"]).success).toBe(false);
    expect(formalAnswerEditableFieldsSchema.safeParse([]).success).toBe(false);
  });

  it("rejects non-question editable free text field bindings on formal routes", () => {
    const base = {
      workspaceId: "ws_workbench-governance",
      personId: "person_workbench-governance",
      editableFields: ["question"],
      blockers: [],
      sourceDocuments: [],
      bindingSummary: {
        totalSpeakers: 0,
        confirmedCount: 0,
        unknownCount: 0,
        ignoredCount: 0,
        unresolvedSpeakerLabels: []
      },
      analysisLenses: [],
      evidencePipeline: {
        windowCount: 0,
        providerTraceCount: 0,
        validatedObservationCount: 0,
        rejectedObservationCount: 0,
        evidenceRefCount: 0,
        personEvidenceIndexCount: 0
      },
      personaHead: {
        activeCommitId: "commit_workbench-governance",
        updatedAt: createdAt
      },
      versions: [],
      activeDocument: {
        available: false
      },
      answerDefaults: {
        policyVersion: "answer-policy-v1",
        commitSelector: {
          kind: "active_head"
        }
      }
    };

    expect(
      workbenchReadinessSchema.safeParse({
        ...base,
        fieldBindings: [
          {
            fieldName: "question",
            ownerModule: "Answer",
            routeScope: "formal_answer",
            treatment: "editable_free_text",
            suppliedBy: "user"
          }
        ]
      }).success
    ).toBe(true);

    expect(
      workbenchReadinessSchema.safeParse({
        ...base,
        fieldBindings: [
          {
            fieldName: "personaCommitId",
            ownerModule: "PersonaRepositoryCommit",
            routeScope: "formal_answer",
            treatment: "editable_free_text",
            suppliedBy: "user"
          }
        ]
      }).success
    ).toBe(false);
  });
});
