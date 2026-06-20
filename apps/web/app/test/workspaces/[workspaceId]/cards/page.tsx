"use client";

import { useMemo } from "react";
import { useParams } from "next/navigation";
import { Paper, Stack, Typography } from "@mui/material";
import type { AttitudeCard, EvidenceSpan, LearnedPatternSummary as LearnedPatternSummaryModel } from "@persona-agent/contracts";
import { AttitudeCardAuditTable, LearnedPatternSummary, WorkflowShell } from "@persona-agent/ui";

const now = "2026-06-20T10:00:00.000Z";

export default function TestCardsComparisonPage() {
  const params = useParams<{ workspaceId: string }>();
  const cards = useMemo(() => seedCards(params.workspaceId), [params.workspaceId]);
  const evidenceSpans = useMemo(() => seedEvidence(params.workspaceId), [params.workspaceId]);
  const summary = useMemo(() => buildSummary(params.workspaceId, cards, evidenceSpans), [cards, evidenceSpans, params.workspaceId]);

  return (
    <WorkflowShell
      description="Compare compact standard summary output against card-level audit records."
      eyebrow="/test comparison"
      title="Summary to card comparison"
    >
      <Stack spacing={3}>
        <LearnedPatternSummary onDisableCard={() => undefined} summary={summary} />
        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Typography component="h2" sx={{ mb: 2 }} variant="h6">
            Card-level records
          </Typography>
          <AttitudeCardAuditTable
            cards={cards}
            onEdit={() => undefined}
            onInspectEvidence={() => undefined}
            onTransition={() => undefined}
          />
        </Paper>
      </Stack>
    </WorkflowShell>
  );
}

function seedEvidence(workspaceId: string): EvidenceSpan[] {
  return [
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
}

function seedCards(workspaceId: string): AttitudeCard[] {
  return [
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
}

function buildSummary(
  workspaceId: string,
  cards: AttitudeCard[],
  evidenceSpans: EvidenceSpan[]
): LearnedPatternSummaryModel {
  return {
    workspaceId: workspaceId as LearnedPatternSummaryModel["workspaceId"],
    workflowStatus: "answer_ready",
    summary: "1 usable learned pattern is available.",
    usableCardCount: 1,
    disabledCardCount: 0,
    patterns: cards.map((card) => ({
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
