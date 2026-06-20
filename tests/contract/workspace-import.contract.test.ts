import { describe, expect, test } from "vitest";

import {
  createWorkspaceRequestSchema,
  createWorkspaceResponseSchema,
  submitSpeakerBindingRequestSchema,
  timelineReviewResponseSchema,
  uploadSourceDocumentRequestSchema,
  uploadSourceDocumentResponseSchema
} from "@persona-agent/contracts";

describe("workspace import contracts", () => {
  test("workspace creation and transcript upload contracts accept the P0 import shape", () => {
    expect(
      createWorkspaceRequestSchema.parse({
        displayName: "Mentor learning space",
        primaryLanguage: "zh-CN",
        selfOrientation: "INTJ as a learning hint",
        targetOrientation: "OCEAN high openness",
        orientationNotes: "Treat orientation as assumption"
      })
    ).toMatchObject({
      displayName: "Mentor learning space",
      primaryLanguage: "zh-CN"
    });

    expect(
      createWorkspaceResponseSchema.parse({
        workspaceId: "ws_1",
        workflowStatus: "workspace_draft"
      })
    ).toMatchObject({ workflowStatus: "workspace_draft" });

    expect(
      uploadSourceDocumentRequestSchema.parse({
        fileName: "meeting-demo.txt",
        sourceKind: "meeting_txt",
        text: "Alice: hello"
      })
    ).toMatchObject({ sourceKind: "meeting_txt" });

    expect(uploadSourceDocumentRequestSchema.safeParse({ fileName: "demo.pdf", text: "x" }).success).toBe(false);
    expect(
      uploadSourceDocumentResponseSchema.parse({
        sourceDocumentId: "src_1",
        workflowStatus: "source_uploaded",
        normalizationJobId: "job_1"
      })
    ).toMatchObject({ normalizationJobId: "job_1" });
  });

  test("timeline messages stay speaker-neutral before explicit binding", () => {
    expect(
      timelineReviewResponseSchema.safeParse({
        workspaceId: "ws_1",
        workflowStatus: "timeline_ready",
        sourceSpeakers: ["Alice", "Bob"],
        messages: [
          {
            id: "msg_1",
            sequenceIndex: 0,
            sourceSpeakerLabel: "Alice",
            sourceText: "hello",
            sourceStartOffset: 0,
            sourceEndOffset: 5,
            parseConfidence: 0.9,
            role: "ideal_role"
          }
        ],
        warnings: []
      }).success
    ).toBe(false);

    expect(
      submitSpeakerBindingRequestSchema.parse({
        bindings: [
          { sourceSpeakerLabel: "Alice", role: "ideal_role", displayLabel: "Mentor" },
          { sourceSpeakerLabel: "Bob", role: "user", displayLabel: "Me" }
        ]
      })
    ).toMatchObject({ bindings: [{ role: "ideal_role" }, { role: "user" }] });
  });
});
