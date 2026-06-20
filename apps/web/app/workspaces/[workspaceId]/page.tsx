"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Alert, Chip, Paper, Stack, Typography } from "@mui/material";
import type {
  AttitudeCard,
  CanonicalTimelineMessage,
  EvidenceSpan,
  LearnedPatternSummary as LearnedPatternSummaryModel,
  OrientationAssumptions,
  SpeakerBindingInput,
  TransferAnswer
} from "@persona-agent/contracts";
import {
  LearnedPatternSummary,
  SpeakerBindingForm,
  TransferAnswerPanel,
  TransferQuestionForm,
  UploadTimelineReview,
  WorkflowShell
} from "@persona-agent/ui";

const demoTranscript =
  "Mentor\n2026/06/19 10:00\n先看证据，再给建议。\n\nStudent\n2026/06/19 10:01\n我会整理材料。";

export default function WorkspaceFlowPage() {
  const params = useParams<{ workspaceId: string }>();
  const [rawText, setRawText] = useState(demoTranscript);
  const [messages, setMessages] = useState<CanonicalTimelineMessage[]>([]);
  const [bindings, setBindings] = useState<SpeakerBindingInput[]>([]);
  const [cards, setCards] = useState<AttitudeCard[]>([]);
  const [answer, setAnswer] = useState<TransferAnswer | null>(null);
  const [correctionSaved, setCorrectionSaved] = useState(false);
  const [orientationAssumptions, setOrientationAssumptions] = useState<OrientationAssumptions | undefined>();
  const sourceSpeakers = useMemo(() => [...new Set(messages.map((message) => message.sourceSpeakerLabel))], [messages]);
  const evidenceSpans = useMemo(() => buildEvidenceSpans(params.workspaceId, messages, bindings), [bindings, messages, params.workspaceId]);
  const summary = useMemo(() => buildSummary(params.workspaceId, cards, evidenceSpans), [cards, evidenceSpans, params.workspaceId]);

  useEffect(() => {
    const stored = globalThis.localStorage?.getItem(`persona-agent:orientation:${params.workspaceId}`);
    if (!stored) {
      return;
    }
    try {
      setOrientationAssumptions(JSON.parse(stored) as OrientationAssumptions);
    } catch {
      setOrientationAssumptions(undefined);
    }
  }, [params.workspaceId]);

  function normalize() {
    setMessages(parseDemoTranscript(rawText));
    setBindings([]);
    setCards([]);
    setAnswer(null);
    setCorrectionSaved(false);
  }

  function confirmBinding(nextBindings: SpeakerBindingInput[]) {
    setBindings(nextBindings);
    const nextEvidence = buildEvidenceSpans(params.workspaceId, messages, nextBindings);
    setCards(buildCards(params.workspaceId, nextEvidence));
    setAnswer(null);
    setCorrectionSaved(false);
  }

  return (
    <WorkflowShell
      description="Upload source text, review the speaker-neutral timeline, then bind product roles."
      eyebrow="Workspace flow"
      title="Import and bind evidence"
    >
      <Stack spacing={3}>
        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ alignItems: { md: "center" } }}>
            <Typography sx={{ flex: 1 }} variant="body2">
              Workspace: {params.workspaceId}
            </Typography>
            <Chip color={bindings.length > 0 ? "success" : messages.length > 0 ? "warning" : "default"} label={statusLabel(messages, bindings)} />
          </Stack>
        </Paper>

        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <UploadTimelineReview
            messages={messages}
            onNormalize={normalize}
            onRawTextChange={setRawText}
            rawText={rawText}
            sourceSpeakers={sourceSpeakers}
            warnings={messages.length === 0 ? [] : ["Product roles are intentionally absent before binding."]}
          />
        </Paper>

        {messages.length > 0 ? (
          <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
            <SpeakerBindingForm onSubmit={confirmBinding} sourceSpeakers={sourceSpeakers} />
          </Paper>
        ) : null}

        {bindings.length > 0 && cards.length > 0 ? (
          <LearnedPatternSummary
            onDisableCard={(cardId) =>
              setCards((current) =>
                current.map((card) => (card.id === cardId ? { ...card, reviewStatus: "disabled" } : card))
              )
            }
            orientationAssumptions={orientationAssumptions}
            summary={summary}
          />
        ) : null}

        {bindings.length > 0 ? (
          <Alert severity="success">
            Binding complete. Transfer answers can now use reviewed evidence from the bound source speakers.
          </Alert>
        ) : null}

        {bindings.length > 0 && cards.length > 0 ? (
          <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
            <TransferQuestionForm
              onSubmit={(questionText) => setAnswer(buildAnswer(params.workspaceId, questionText, cards, evidenceSpans))}
            />
          </Paper>
        ) : null}

        {answer ? (
          <TransferAnswerPanel
            answer={answer}
            orientationAssumptions={orientationAssumptions}
            onFeedback={() => {
              setCorrectionSaved(true);
            }}
          />
        ) : null}

        {correctionSaved ? <Alert severity="success">Correction guidance saved.</Alert> : null}
      </Stack>
    </WorkflowShell>
  );
}

function buildAnswer(
  workspaceId: string,
  questionText: string,
  cards: AttitudeCard[],
  evidenceSpans: EvidenceSpan[]
): TransferAnswer {
  const usableCards = cards.filter((card) => card.reviewStatus !== "disabled" && card.reviewStatus !== "deferred");
  const answerMode = /weather|天气|股价|price/i.test(questionText) || usableCards.length === 0 ? "no_answer" : "bounded";
  return {
    id: "ans_demo",
    workspaceId: workspaceId as TransferAnswer["workspaceId"],
    questionId: "q_demo",
    answerMode,
    summary:
      answerMode === "no_answer"
        ? "I do not have enough reviewed evidence to answer this safely."
        : "Based on reviewed patterns, prepare by collecting concrete evidence first, then adapt the guidance to the current situation.",
    directEvidence: answerMode === "no_answer" ? [] : evidenceSpans.map((span) => span.quote),
    appliedGuidance: answerMode === "no_answer" ? [] : usableCards.map((card) => card.claim),
    boundaries:
      answerMode === "no_answer"
        ? ["No reviewed cards or source evidence support this question yet."]
        : ["Evidence supports judgment style transfer, not guaranteed outcomes."],
    usedCardIds: answerMode === "no_answer" ? [] : usableCards.map((card) => card.id),
    citedEvidenceSpanIds: answerMode === "no_answer" ? [] : evidenceSpans.map((span) => span.id),
    providerTraceRef: null,
    createdAt: "2026-06-20T10:00:00.000Z"
  };
}

function statusLabel(messages: CanonicalTimelineMessage[], bindings: SpeakerBindingInput[]) {
  if (bindings.length > 0) {
    return "binding_complete";
  }
  if (messages.length > 0) {
    return "timeline_ready";
  }
  return "workspace_draft";
}

function parseDemoTranscript(text: string): CanonicalTimelineMessage[] {
  return text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .flatMap((block, index) => {
      const lines = block
        .split(/\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length < 3) {
        return [];
      }
      const sourceText = lines.slice(2).join("\n");
      return [
        {
          id: `msg_${index + 1}`,
          sequenceIndex: index,
          sourceSpeakerLabel: lines[0]!,
          sourceText,
          sourceStartOffset: 0,
          sourceEndOffset: block.length,
          parseConfidence: 0.9,
          parseWarnings: []
        }
      ];
    });
}

function buildEvidenceSpans(
  workspaceId: string,
  messages: CanonicalTimelineMessage[],
  bindings: SpeakerBindingInput[]
): EvidenceSpan[] {
  const roleBySpeaker = new Map(bindings.map((binding) => [binding.sourceSpeakerLabel, binding.role]));
  return messages.flatMap((message) => {
    const boundRole = roleBySpeaker.get(message.sourceSpeakerLabel);
    if (boundRole !== "ideal_role") {
      return [];
    }
    return [
      {
        id: `ev_${message.id}`,
        workspaceId: workspaceId as EvidenceSpan["workspaceId"],
        sourceDocumentId: "src_demo",
        timelineMessageIds: [message.id],
        sourceSpeakerLabel: message.sourceSpeakerLabel,
        boundRole,
        quote: message.sourceText,
        sourceStartOffset: message.sourceStartOffset,
        sourceEndOffset: message.sourceEndOffset,
        supportKind: "direct_expression",
        confidence: message.parseConfidence,
        createdAt: "2026-06-20T10:00:00.000Z"
      }
    ];
  });
}

function buildCards(workspaceId: string, evidenceSpans: EvidenceSpan[]): AttitudeCard[] {
  return evidenceSpans.map((span, index) => ({
    id: `card_${index + 1}`,
    workspaceId: workspaceId as AttitudeCard["workspaceId"],
    title: "Prioritizes evidence before advice",
    claim: "The target speaker tends to ask for concrete evidence before giving guidance.",
    category: "decision_style",
    supportKind: span.supportKind,
    evidenceSpanIds: [span.id],
    confidence: 0.86,
    reviewStatus: "proposed",
    userEditedClaim: null,
    createdAt: "2026-06-20T10:00:00.000Z",
    updatedAt: "2026-06-20T10:00:00.000Z"
  }));
}

function buildSummary(
  workspaceId: string,
  cards: AttitudeCard[],
  evidenceSpans: EvidenceSpan[]
): LearnedPatternSummaryModel {
  const usableCards = cards.filter((card) => card.reviewStatus !== "disabled" && card.reviewStatus !== "deferred");
  const disabledCardCount = cards.filter((card) => card.reviewStatus === "disabled").length;
  return {
    workspaceId: workspaceId as LearnedPatternSummaryModel["workspaceId"],
    workflowStatus: "cards_review_required",
    summary: `${usableCards.length} usable learned pattern${usableCards.length === 1 ? " is" : "s are"} available.`,
    usableCardCount: usableCards.length,
    disabledCardCount,
    patterns: usableCards.map((card) => ({
      id: card.id,
      title: card.title,
      claim: card.claim,
      category: card.category,
      supportKind: card.supportKind,
      evidenceSpanIds: card.evidenceSpanIds,
      confidence: card.confidence,
      reviewStatus: card.reviewStatus
    })),
    evidenceSpans
  };
}
