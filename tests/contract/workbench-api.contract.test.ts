import { describe, expect, it } from "vitest";

import {
  formalWorkbenchAnswerRequestSchema,
  workbenchCommitRunRequestSchema,
  workbenchEvidenceTraceResponseSchema,
  workbenchReadinessResponseSchema
} from "@persona-agent/contracts";

const createdAt = "2026-06-28T00:00:00.000Z";

describe("Workbench API contracts", () => {
  it("accepts readiness with only question as formal editable free text", () => {
    const readiness = workbenchReadinessResponseSchema.parse({
      data: {
        workspaceId: "ws_workbench-contract",
        personId: "person_workbench-contract",
        editableFields: ["question"],
        blockers: [],
        sourceDocuments: [
          {
            sourceDocumentId: "src_workbench-contract",
            rawTextHash: "hash_source",
            status: "parsed",
            importQualityStatus: "parsed",
            createdAt
          }
        ],
        bindingSummary: {
          totalSpeakers: 1,
          confirmedCount: 1,
          unknownCount: 0,
          ignoredCount: 0,
          unresolvedSpeakerLabels: []
        },
        analysisLenses: [
          {
            analysisLensId: "lens_workbench-contract",
            name: "Default lens",
            targetPersonIds: ["person_workbench-contract"]
          }
        ],
        evidencePipeline: {
          windowCount: 0,
          providerTraceCount: 0,
          validatedObservationCount: 0,
          rejectedObservationCount: 0,
          evidenceRefCount: 0,
          personEvidenceIndexCount: 0
        },
        personaHead: {
          activeCommitId: "commit_workbench-contract",
          updatedAt: createdAt
        },
        versions: [
          {
            personaCommitId: "commit_workbench-contract",
            commitNumber: 1,
            trigger: "source_merge",
            createdAt,
            isActiveHead: true,
            hasPersonaDocument: true,
            sourceDocumentIds: ["src_workbench-contract"],
            summaryLabel: "v1 active"
          }
        ],
        activeDocument: {
          personaCommitId: "commit_workbench-contract",
          available: true,
          generatedAt: createdAt
        },
        answerDefaults: {
          policyVersion: "answer-policy-v1",
          commitSelector: {
            kind: "active_head",
            personaCommitId: "commit_workbench-contract"
          }
        },
        fieldBindings: [
          {
            fieldName: "question",
            ownerModule: "Answer",
            routeScope: "formal_answer",
            treatment: "editable_free_text",
            suppliedBy: "user"
          },
          {
            fieldName: "personaCommitId",
            ownerModule: "PersonaRepositoryCommit",
            routeScope: "formal_answer",
            treatment: "selector",
            suppliedBy: "versions"
          }
        ]
      }
    }).data;

    expect(readiness.editableFields).toEqual(["question"]);
    expect(readiness.versions[0]?.isActiveHead).toBe(true);
  });

  it("rejects extra manual DTO fields in formal commit-run requests", () => {
    expect(
      workbenchCommitRunRequestSchema.safeParse({
        sourceDocumentId: "src_workbench-contract",
        analysisLensId: "lens_workbench-contract",
        trigger: "source_merge"
      }).success
    ).toBe(true);

    expect(
      workbenchCommitRunRequestSchema.safeParse({
        snapshotSeeds: [],
        pipelineManifest: {},
        quote: "manual quote"
      }).success
    ).toBe(false);
  });

  it("models evidence trace as read-only stored module data", () => {
    const trace = workbenchEvidenceTraceResponseSchema.parse({
      data: {
        workspaceId: "ws_workbench-contract",
        personId: "person_workbench-contract",
        personaCommitId: "commit_workbench-contract",
        observationRecords: [],
        evidenceRefs: [],
        evidenceWindows: [],
        providerTraces: [],
        timelineMessages: [],
        sourceDocuments: []
      }
    }).data;

    expect(trace.evidenceRefs).toEqual([]);
    expect(trace.timelineMessages).toEqual([]);
  });

  it("accepts only formal answer request subset without requestedMode", () => {
    expect(
      formalWorkbenchAnswerRequestSchema.safeParse({
        personId: "person_workbench-contract",
        personaCommitId: "commit_workbench-contract",
        question: "How should I frame this recommendation?",
        policyVersion: "answer-policy-v1"
      }).success
    ).toBe(true);

    expect(
      formalWorkbenchAnswerRequestSchema.safeParse({
        personId: "person_workbench-contract",
        personaCommitId: "commit_workbench-contract",
        question: "How should I frame this recommendation?",
        requestedMode: "direct"
      }).success
    ).toBe(false);
  });
});
