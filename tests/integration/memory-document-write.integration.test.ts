import { describe, expect, it } from "vitest";

import { demoWorkspaceFixture } from "@persona-agent/ai";
import {
  InMemoryAttitudeCardRepository,
  InMemoryCorrectionGuidanceRepository,
  InMemoryEvidenceGapRepository,
  InMemoryMemoryRepository,
  InMemoryPersonalityRepository,
  InMemorySourceDocumentRepository,
  InMemorySpeakerBindingRepository,
  InMemoryWorkspaceRepository
} from "@persona-agent/db";

import { runWriteMemoryDocumentJob } from "../../apps/worker/src/jobs/write-memory-document.js";
import { createTestLlmProvider } from "../utils/test-llm-provider.js";

describe("memory document write worker", () => {
  it("creates a rendered source-linked memory document with noop indexing", async () => {
    const corrections = new InMemoryCorrectionGuidanceRepository();
    await corrections.createFeedbackWithGuidance(
      "ws_1",
      "ans_1",
      {
        feedbackType: "incorrect_or_incomplete",
        userDetails: "Too certain",
        answerContextSnapshot: {
          summary: "Prepare with evidence.",
          answerMode: "bounded",
          boundaries: ["Evidence supports style only."],
          usedCardIds: ["card_1"],
          citedEvidenceSpanIds: ["ev_1"]
        }
      },
      {
        correctionKind: "too_certain",
        structuredGuidance: "State uncertainty explicitly and cite answer boundaries."
      }
    );
    const memory = new InMemoryMemoryRepository();
    const result = await runWriteMemoryDocumentJob(
      {
        jobId: "job_1",
        workspaceId: "ws_1",
        trigger: "feedback_submitted",
        sourceRecordRefs: [{ type: "correction_guidance", id: "corr_1" }]
      },
      { corrections, memory }
    );

    expect(result.status).toBe("memory_ready");
    const current = await memory.getCurrent("ws_1");
    expect(current.entries[0]!.sourceRefs[0]!.type).toBe("correction_guidance");
    expect(current.version?.renderedMarkdown).toContain("State uncertainty");
  });

  it("extracts personality signals and memory entries from bound interview evidence", async () => {
    const repositories = await seedPersonalityWorkspace();
    const workspace = repositories.workspace;
    const fixture = repositories.fixture;
    const rawText = JSON.stringify({
      signals: [
        {
          workspaceId: workspace.id,
          dimension: "OCEAN_conscientiousness",
          observedDirection: "The target asks for evidence before advice.",
          subjectRole: "ideal_role",
          evidenceSpanIds: ["ev_1"],
          confidence: 0.82,
          counterEvidenceSpanIds: [],
          source: "llm_extracted"
        }
      ],
      memoryPatch: {
        entries: [
          {
            workspaceId: workspace.id,
            kind: "judgment_pattern",
            status: "active",
            content: "Ask for evidence before giving guidance.",
            sourceRefs: [{ type: "attitude_card", id: fixture.cards[0]!.id }],
            confidence: 0.86,
            embeddingText:
              "judgment_pattern evidence before advice; dimension:ocean:conscientiousness; behavior:evidence-before-advice",
            graphHints: [
              "dimension:ocean:conscientiousness",
              "behavior:evidence-before-advice",
              "retrieval:evidence-boundary"
            ]
          }
        ]
      }
    });

    const result = await runWriteMemoryDocumentJob(
      {
        jobId: "job_2",
        workspaceId: workspace.id,
        trigger: "binding_complete",
        version: 2,
        sourceRecordRefs: []
      },
      {
        ...repositories,
        provider: createTestLlmProvider({ rawText })
      }
    );

    expect(result.status).toBe("memory_ready");
    const current = await repositories.memory.getCurrent(workspace.id);
    expect(current.entries[0]?.graphHints).toContain("dimension:ocean:conscientiousness");
    expect(current.version?.renderedMarkdown).toContain("Personality Signals");
    const latestExtraction = await repositories.personality.getLatestForWorkspace(workspace.id);
    expect(latestExtraction.run?.status).toBe("completed");
    expect(latestExtraction.signals[0]?.dimension).toBe("OCEAN_conscientiousness");
  });

  it("marks extraction failed without replacing current memory when provider output is invalid", async () => {
    const repositories = await seedPersonalityWorkspace();
    const workspace = repositories.workspace;
    await repositories.memory.saveVersion(
      workspace.id,
      [
        {
          id: "mem_existing",
          workspaceId: workspace.id,
          kind: "judgment_pattern",
          status: "active",
          content: "Existing memory should stay active.",
          sourceRefs: [{ type: "attitude_card", id: "card_1" }],
          confidence: 0.8,
          embeddingText: "existing memory",
          graphHints: ["dimension:ocean:conscientiousness", "behavior:existing", "retrieval:existing"],
          createdAt: "2026-06-20T10:00:00.000Z",
          updatedAt: "2026-06-20T10:00:00.000Z"
        }
      ],
      "# Memory Document\n\n- Existing memory should stay active."
    );

    const before = await repositories.memory.getCurrent(workspace.id);
    const result = await runWriteMemoryDocumentJob(
      {
        jobId: "job_3",
        workspaceId: workspace.id,
        trigger: "binding_complete",
        version: 2,
        sourceRecordRefs: []
      },
      {
        ...repositories,
        provider: createTestLlmProvider({ rawText: "not-json" })
      }
    );

    expect(result.status).toBe("memory_failed");
    const after = await repositories.memory.getCurrent(workspace.id);
    expect(after.version?.id).toBe(before.version?.id);
    expect(after.entries[0]?.content).toBe("Existing memory should stay active.");
    const latestExtraction = await repositories.personality.getLatestForWorkspace(workspace.id);
    expect(latestExtraction.run?.status).toBe("failed");
  });
});

async function seedPersonalityWorkspace() {
  const workspaces = new InMemoryWorkspaceRepository();
  const sourceDocuments = new InMemorySourceDocumentRepository();
  const speakerBindings = new InMemorySpeakerBindingRepository();
  const attitudeCards = new InMemoryAttitudeCardRepository();
  const corrections = new InMemoryCorrectionGuidanceRepository();
  const evidenceGaps = new InMemoryEvidenceGapRepository();
  const memory = new InMemoryMemoryRepository();
  const personality = new InMemoryPersonalityRepository();
  const workspace = await workspaces.create({
    displayName: "Personality memory workspace",
    primaryLanguage: "zh-CN",
    selfOrientation: "ENFP high openness",
    targetOrientation: "INTJ high conscientiousness",
    orientationNotes: "Use as assumption only.",
    personalityDimensionSet: "combined_mbti_ocean"
  });
  const fixture = demoWorkspaceFixture(workspace.id);
  const sourceDocument = await sourceDocuments.create(workspace.id, {
    fileName: "career.txt",
    sourceKind: "meeting_txt",
    text: fixture.transcriptText
  });
  await sourceDocuments.saveTimeline(sourceDocument.id, fixture.timelineMessages, []);
  await speakerBindings.replaceForWorkspace(workspace.id, fixture.speakerBindings);
  await attitudeCards.saveEvidenceSpans(fixture.evidenceSpans);
  await attitudeCards.saveCards(fixture.cards);
  return {
    workspace,
    fixture,
    workspaces,
    sourceDocuments,
    speakerBindings,
    attitudeCards,
    corrections,
    evidenceGaps,
    memory,
    personality
  };
}
