import { describe, expect, it } from "vitest";

import {
  createWorkspaceRequestSchema,
  createWorkspaceResponseSchema,
  orientationAssumptionsSchema
} from "@persona-agent/contracts";

describe("orientation contracts", () => {
  it("labels workspace orientation as a user-provided assumption", () => {
    const request = createWorkspaceRequestSchema.parse({
      displayName: "Mentor learning space",
      primaryLanguage: "zh-CN",
      selfOrientation: "INTJ",
      targetOrientation: "OCEAN high openness",
      orientationNotes: "Use only as a weak learning direction"
    });

    expect(request).toMatchObject({
      selfOrientation: "INTJ",
      targetOrientation: "OCEAN high openness",
      orientationNotes: "Use only as a weak learning direction"
    });

    expect(
      createWorkspaceResponseSchema.parse({
        workspaceId: "ws_1",
        workflowStatus: "workspace_draft",
        orientationAssumptions: {
          selfOrientation: "INTJ",
          targetOrientation: "OCEAN high openness",
          orientationNotes: "Use only as a weak learning direction",
          assumptionLabel: "user_provided_assumption",
          evidenceOverrideAllowed: false
        }
      })
    ).toMatchObject({
      orientationAssumptions: {
        assumptionLabel: "user_provided_assumption",
        evidenceOverrideAllowed: false
      }
    });
  });

  it("does not allow orientation to be represented as evidence override", () => {
    expect(
      orientationAssumptionsSchema.safeParse({
        targetOrientation: "ENTJ",
        assumptionLabel: "user_provided_assumption",
        evidenceOverrideAllowed: true
      }).success
    ).toBe(false);
  });
});
