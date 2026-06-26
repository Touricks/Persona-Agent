import type {
  AttitudeCard,
  CanonicalTimelineMessage,
  CorrectionGuidance,
  EvidenceGap,
  EvidenceSpan,
  MemoryDocumentResponse,
  SpeakerBindingInput,
  TransferAnswer
} from "@persona-agent/contracts";

const now = "2026-06-20T10:00:00.000Z";

export interface DemoWorkspaceFixture {
  fixtureId: string;
  description: string;
  transcriptText: string;
  timelineMessages: CanonicalTimelineMessage[];
  sourceSpeakers: string[];
  speakerBindings: SpeakerBindingInput[];
  evidenceSpans: EvidenceSpan[];
  cards: AttitudeCard[];
  transferAnswers: TransferAnswer[];
  corrections: CorrectionGuidance[];
  memory: MemoryDocumentResponse;
  evidenceGaps: EvidenceGap[];
}

export function demoWorkspaceFixture(workspaceId: string): DemoWorkspaceFixture {
  const transcriptText =
    "Mentor\n2026/06/19 10:00\n先看证据，再给建议。\n\nStudent\n2026/06/19 10:01\n我会整理材料。";
  const timelineMessages: CanonicalTimelineMessage[] = [
    {
      id: "msg_1",
      sequenceIndex: 0,
      sourceSpeakerLabel: "Mentor",
      sourceText: "先看证据，再给建议。",
      timestamp: "2026-06-19T10:00:00.000Z",
      sourceStartOffset: 0,
      sourceEndOffset: 12,
      parseConfidence: 0.92,
      parseWarnings: []
    },
    {
      id: "msg_2",
      sequenceIndex: 1,
      sourceSpeakerLabel: "Student",
      sourceText: "我会整理材料。",
      timestamp: "2026-06-19T10:01:00.000Z",
      sourceStartOffset: 0,
      sourceEndOffset: 7,
      parseConfidence: 0.9,
      parseWarnings: []
    }
  ];
  const speakerBindings: SpeakerBindingInput[] = [
    { sourceSpeakerLabel: "Mentor", role: "ideal_role", displayLabel: "Mentor" },
    { sourceSpeakerLabel: "Student", role: "user", displayLabel: "Student" }
  ];
  const evidenceSpans: EvidenceSpan[] = [
    {
      id: "ev_1",
      workspaceId: workspaceId as EvidenceSpan["workspaceId"],
      sourceDocumentId: "src_demo",
      timelineMessageIds: ["msg_1"],
      sourceSpeakerLabel: "Mentor",
      boundRole: "ideal_role",
      quote: "先看证据，再给建议。",
      sourceStartOffset: 0,
      sourceEndOffset: 12,
      supportKind: "direct_expression",
      confidence: 0.92,
      createdAt: now
    }
  ];
  const cards: AttitudeCard[] = [
    {
      id: "card_1",
      workspaceId: workspaceId as AttitudeCard["workspaceId"],
      title: "Evidence before advice",
      claim: "The target speaker asks for evidence before giving guidance.",
      category: "decision_style",
      supportKind: "direct_expression",
      evidenceSpanIds: ["ev_1"],
      confidence: 0.86,
      reviewStatus: "accepted",
      userEditedClaim: null,
      createdAt: now,
      updatedAt: now
    }
  ];
  const transferAnswers: TransferAnswer[] = [
    {
      id: "ans_demo",
      workspaceId: workspaceId as TransferAnswer["workspaceId"],
      questionId: "q_demo",
      answerMode: "bounded",
      summary: "A configured LLM should explain how to collect evidence first, then adapt the guidance.",
      directEvidence: evidenceSpans.map((span) => span.quote),
      appliedGuidance: cards.map((card) => card.claim),
      boundaries: ["Evidence supports judgment style transfer, not guaranteed outcomes."],
      usedCardIds: cards.map((card) => card.id),
      citedEvidenceSpanIds: evidenceSpans.map((span) => span.id),
      providerTraceRef: "fixture-provider-trace",
      createdAt: now
    }
  ];
  const corrections: CorrectionGuidance[] = [
    {
      id: "corr_1",
      workspaceId: workspaceId as CorrectionGuidance["workspaceId"],
      answerId: "ans_demo",
      feedbackEventId: "fb_1",
      correctionKind: "too_certain",
      userNote: "Too certain",
      structuredGuidance: "State uncertainty explicitly and cite answer boundaries.",
      status: "active",
      createdAt: now,
      updatedAt: now
    }
  ];
  const memory = buildMemory(workspaceId);
  const evidenceGaps: EvidenceGap[] = [
    {
      id: "gap_1",
      workspaceId: workspaceId as EvidenceGap["workspaceId"],
      questionId: "q_1",
      questionText: "What will the weather be tomorrow?",
      normalizedQuestion: "what will the weather be tomorrow",
      answerMode: "no_answer",
      status: "open",
      similarQuestionCount: 2,
      createdAt: now,
      updatedAt: now
    }
  ];

  return {
    fixtureId: "workspace.demo.evidence-first",
    description: "Speaker-neutral transcript, explicit role binding, reviewed evidence, and provider-backed answer fixture.",
    transcriptText,
    timelineMessages,
    sourceSpeakers: ["Mentor", "Student"],
    speakerBindings,
    evidenceSpans,
    cards,
    transferAnswers,
    corrections,
    memory,
    evidenceGaps
  };
}

function buildMemory(workspaceId: string): MemoryDocumentResponse {
  return {
    workflowStatus: "memory_ready",
    document: {
      id: "memdoc_1",
      workspaceId: workspaceId as MemoryDocumentResponse["document"]["workspaceId"],
      currentVersionId: "memver_1",
      status: "active",
      createdAt: now,
      updatedAt: now
    },
    version: {
      id: "memver_1",
      workspaceId: workspaceId as MemoryDocumentResponse["document"]["workspaceId"],
      memoryDocumentId: "memdoc_1",
      renderedMarkdown: "# Memory Document\n\n- (correction) State uncertainty explicitly and cite answer boundaries.",
      entryIds: ["mem_1"],
      createdAt: now
    },
    entries: [
      {
        id: "mem_1",
        workspaceId: workspaceId as MemoryDocumentResponse["document"]["workspaceId"],
        kind: "correction",
        status: "active",
        content: "State uncertainty explicitly and cite answer boundaries.",
        sourceRefs: [{ type: "correction_guidance", id: "corr_1" }],
        confidence: 0.9,
        embeddingText:
          "correction: State uncertainty explicitly and cite answer boundaries; dimension:mbti:J_P; behavior:evidence-boundary",
        graphHints: ["dimension:mbti:J_P", "behavior:evidence-boundary", "retrieval:bounded-answer"],
        createdAt: now,
        updatedAt: now
      }
    ],
    personalityExtraction: {
      run: {
        id: "prun_1",
        workspaceId: workspaceId as MemoryDocumentResponse["document"]["workspaceId"],
        dimensionSet: "combined_mbti_ocean",
        orientationSnapshot: {
          selfOrientation: "ENFP high openness",
          targetOrientation: "INTJ high conscientiousness",
          orientationNotes: "Use as assumption only.",
          assumptionLabel: "user_provided_assumption",
          evidenceOverrideAllowed: false
        },
        signalIds: ["psig_1"],
        providerTraceRef: "fixture-provider-trace",
        status: "completed",
        failureReason: null,
        createdAt: now,
        updatedAt: now
      },
      signals: [
        {
          id: "psig_1",
          workspaceId: workspaceId as MemoryDocumentResponse["document"]["workspaceId"],
          runId: "prun_1",
          dimension: "OCEAN_conscientiousness",
          observedDirection: "The target asks for evidence before advice.",
          subjectRole: "ideal_role",
          evidenceSpanIds: ["ev_1"],
          confidence: 0.82,
          counterEvidenceSpanIds: [],
          source: "fixture_expected",
          createdAt: now
        }
      ]
    },
    indexerMode: "noop"
  };
}
