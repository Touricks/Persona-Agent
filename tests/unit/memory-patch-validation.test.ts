import { describe, expect, it } from "vitest";

import {
  PersonalityMemoryValidationError,
  applyMemoryPatch,
  buildMemoryPatchInput,
  renderMemoryDocument,
  validatePersonalityMemoryExtraction
} from "@persona-agent/persona-core";

describe("memory patch validation", () => {
  it("builds source-linked correction memory entries and renders a document", () => {
    const patch = buildMemoryPatchInput({
      workspaceId: "ws_1",
      corrections: [
        {
          id: "corr_1",
          structuredGuidance: "State uncertainty explicitly and cite answer boundaries.",
          status: "active"
        }
      ]
    });
    const applied = applyMemoryPatch({ workspaceId: "ws_1", patch });

    expect(applied.entries).toHaveLength(1);
    expect(applied.application.status).toBe("valid");
    expect(renderMemoryDocument(applied.entries)).toContain("State uncertainty");
  });

  it("rejects orientation-only personality memory entries without behavior and evidence-backed card refs", () => {
    expect(() =>
      validatePersonalityMemoryExtraction({
        dimensionSet: "combined_mbti_ocean",
        evidenceSpans: [
          {
            id: "ev_1",
            workspaceId: "ws_1",
            sourceDocumentId: "src_1",
            timelineMessageIds: ["msg_1"],
            sourceSpeakerLabel: "Mentor",
            boundRole: "ideal_role",
            quote: "先压缩成目标、约束、下一步验证。",
            sourceStartOffset: 0,
            sourceEndOffset: 16,
            supportKind: "direct_expression",
            confidence: 0.9,
            createdAt: "2026-06-20T10:00:00.000Z"
          }
        ],
        attitudeCards: [],
        signals: [
          {
            workspaceId: "ws_1",
            dimension: "OCEAN_conscientiousness",
            observedDirection: "Structured validation discipline.",
            subjectRole: "ideal_role",
            evidenceSpanIds: ["ev_1"],
            confidence: 0.8,
            counterEvidenceSpanIds: [],
            source: "llm_extracted"
          }
        ],
        memoryPatch: {
          entries: [
            {
              workspaceId: "ws_1",
              kind: "judgment_pattern",
              status: "active",
              content: "Target is high conscientiousness because the user expected INTJ.",
              sourceRefs: [{ type: "feedback_event", id: "fb_1" }],
              confidence: 0.8,
              embeddingText: "orientation only INTJ high conscientiousness",
              graphHints: ["dimension:ocean:conscientiousness", "mbti:target:INTJ:assumption"]
            }
          ]
        }
      })
    ).toThrow(PersonalityMemoryValidationError);
  });
});
