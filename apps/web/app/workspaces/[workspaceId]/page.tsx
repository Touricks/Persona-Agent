"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Alert, Button, Chip, Paper, Stack, Step, StepLabel, Stepper, Typography } from "@mui/material";
import { demoWorkspaceFixture } from "@persona-agent/ai/demo/workspace-demo";
import type {
  AttitudeCard,
  CanonicalTimelineMessage,
  EvidenceSpan,
  LearnedPatternSummary as LearnedPatternSummaryModel,
  OrientationAssumptions,
  SourceKind,
  SpeakerBindingInput,
  TransferAnswer
} from "@persona-agent/contracts";
import { normalizeTranscript } from "@persona-agent/persona-core/normalization/canonical-timeline";
import {
  LearnedPatternSummary,
  SpeakerBindingForm,
  TransferAnswerPanel,
  TransferQuestionForm,
  WorkflowShell
} from "@persona-agent/ui";
import { UploadTimelineReview } from "@persona-agent/ui/workflow/UploadTimelineReview";

const workflowSteps = [
  { id: "import", label: "Import" },
  { id: "binding", label: "Bind speakers" },
  { id: "patterns", label: "Review patterns" },
  { id: "answer", label: "Ask question" }
] as const;

export default function WorkspaceFlowPage() {
  const params = useParams<{ workspaceId: string }>();
  const demoFixture = useMemo(() => demoWorkspaceFixture(params.workspaceId), [params.workspaceId]);
  const [rawText, setRawText] = useState(demoFixture.transcriptText);
  const [sourceKind, setSourceKind] = useState<SourceKind>("unknown_txt");
  const [activeStep, setActiveStep] = useState(0);
  const [messages, setMessages] = useState<CanonicalTimelineMessage[]>([]);
  const [bindings, setBindings] = useState<SpeakerBindingInput[]>([]);
  const [cards, setCards] = useState<AttitudeCard[]>([]);
  const [answer, setAnswer] = useState<TransferAnswer | null>(null);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [answerLoading, setAnswerLoading] = useState(false);
  const [correctionSaved, setCorrectionSaved] = useState(false);
  const [orientationAssumptions, setOrientationAssumptions] = useState<OrientationAssumptions | undefined>();
  const sourceSpeakers = useMemo(() => [...new Set(messages.map((message) => message.sourceSpeakerLabel))], [messages]);
  const evidenceSpans = useMemo(() => buildEvidenceSpans(params.workspaceId, messages, bindings), [bindings, messages, params.workspaceId]);
  const summary = useMemo(() => buildSummary(params.workspaceId, cards, evidenceSpans), [cards, evidenceSpans, params.workspaceId]);
  const activeStepId = workflowSteps[activeStep]?.id ?? "import";
  const canGoNext = canAdvance(activeStep, messages, bindings, cards);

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

  function updateRawText(value: string) {
    setRawText(value);
    setMessages([]);
    setBindings([]);
    setCards([]);
    setAnswer(null);
    setAnswerError(null);
    setCorrectionSaved(false);
    setActiveStep(0);
  }

  function normalize() {
    setMessages(parseDemoTranscript(rawText, sourceKind));
    setBindings([]);
    setCards([]);
    setAnswer(null);
    setAnswerError(null);
    setCorrectionSaved(false);
    setActiveStep(0);
  }

  function confirmBinding(nextBindings: SpeakerBindingInput[]) {
    setBindings(nextBindings);
    const nextEvidence = buildEvidenceSpans(params.workspaceId, messages, nextBindings);
    setCards(buildCards(params.workspaceId, nextEvidence));
    setAnswer(null);
    setAnswerError(null);
    setCorrectionSaved(false);
    setActiveStep(2);
  }

  async function requestProviderAnswer(questionText: string) {
    setAnswer(null);
    setAnswerError(null);
    setAnswerLoading(true);
    try {
      const response = await fetch("/api/transfer-answer", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          workspaceId: params.workspaceId,
          questionText,
          cards,
          evidenceSpans
        })
      });
      const body = (await response.json()) as TransferAnswer | { error?: { message?: string } };
      if (!response.ok) {
        setAnswerError("provider-unavailable: " + ("error" in body ? body.error?.message ?? "missing provider" : "missing provider"));
        return;
      }
      setAnswer(body as TransferAnswer);
    } catch (error) {
      setAnswerError(`provider-unavailable: ${error instanceof Error ? error.message : "request failed"}`);
    } finally {
      setAnswerLoading(false);
    }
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
          <Stack spacing={2}>
            <Stepper activeStep={activeStep}>
              {workflowSteps.map((step) => (
                <Step key={step.id}>
                  <StepLabel>{step.label}</StepLabel>
                </Step>
              ))}
            </Stepper>
            <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between" }}>
              <Button
                disabled={activeStep === 0}
                onClick={() => setActiveStep((current) => Math.max(0, current - 1))}
                variant="outlined"
              >
                Previous
              </Button>
              <Button
                disabled={!canGoNext}
                onClick={() => setActiveStep((current) => Math.min(workflowSteps.length - 1, current + 1))}
                variant="contained"
              >
                Next
              </Button>
            </Stack>
          </Stack>
        </Paper>

        {activeStepId === "import" ? (
          <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
            <UploadTimelineReview
              messages={messages}
              onNormalize={normalize}
              onRawTextChange={updateRawText}
              onSourceKindChange={setSourceKind}
              rawText={rawText}
              sourceKind={sourceKind}
              sourceSpeakers={sourceSpeakers}
              warnings={messages.length === 0 ? [] : ["Product roles are intentionally absent before binding."]}
            />
          </Paper>
        ) : null}

        {activeStepId === "binding" && messages.length > 0 ? (
          <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
            <SpeakerBindingForm onSubmit={confirmBinding} sourceSpeakers={sourceSpeakers} />
          </Paper>
        ) : null}

        {activeStepId === "patterns" && bindings.length > 0 ? (
          <Alert severity="success">
            Binding complete. Transfer answers can now use reviewed evidence from the bound source speakers.
          </Alert>
        ) : null}

        {activeStepId === "patterns" && bindings.length > 0 && cards.length > 0 ? (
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

        {activeStepId === "answer" && bindings.length > 0 && cards.length > 0 ? (
          <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
            <TransferQuestionForm
              onSubmit={(questionText) => {
                void requestProviderAnswer(questionText);
              }}
            />
          </Paper>
        ) : null}

        {activeStepId === "answer" && answerLoading ? <Alert severity="info">Generating answer with configured provider...</Alert> : null}
        {activeStepId === "answer" && answerError ? <Alert severity="error">{answerError}</Alert> : null}

        {activeStepId === "answer" && answer ? (
          <TransferAnswerPanel
            answer={answer}
            orientationAssumptions={orientationAssumptions}
            onFeedback={() => {
              setCorrectionSaved(true);
            }}
          />
        ) : null}

        {activeStepId === "answer" && correctionSaved ? <Alert severity="success">Correction guidance saved.</Alert> : null}
      </Stack>
    </WorkflowShell>
  );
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

function canAdvance(
  step: number,
  messages: CanonicalTimelineMessage[],
  bindings: SpeakerBindingInput[],
  cards: AttitudeCard[]
) {
  if (step === 0) {
    return messages.length > 0;
  }
  if (step === 1) {
    return bindings.length > 0;
  }
  if (step === 2) {
    return bindings.length > 0 && cards.length > 0;
  }
  return false;
}

function parseDemoTranscript(text: string, sourceKind: SourceKind): CanonicalTimelineMessage[] {
  return normalizeTranscript({
    sourceDocumentId: "src_demo",
    sourceKind,
    text
  }).messages;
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
        id: `ev_${message.id.replaceAll("_", "-")}`,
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
