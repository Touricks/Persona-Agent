"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Paper, Stack, Typography } from "@mui/material";
import type { AttitudeCard, CardReviewStatus, EvidenceSpan } from "@persona-agent/contracts";
import {
  AttitudeCardAuditTable,
  AttitudeCardEditDialog,
  EvidenceSpanInspector,
  WorkflowShell
} from "@persona-agent/ui";

const now = "2026-06-20T10:00:00.000Z";

export default function TestWorkspaceAuditPage() {
  const params = useParams<{ workspaceId: string }>();
  const evidenceSpans = useMemo(() => seedEvidence(params.workspaceId), [params.workspaceId]);
  const [cards, setCards] = useState<AttitudeCard[]>(() => seedCards(params.workspaceId));
  const [editingCard, setEditingCard] = useState<AttitudeCard | null>(null);
  const [inspectedCard, setInspectedCard] = useState<AttitudeCard | null>(null);

  function transition(cardId: string, reviewStatus: CardReviewStatus, userEditedClaim?: string | null) {
    setCards((current) =>
      current.map((card) =>
        card.id === cardId
          ? {
              ...card,
              reviewStatus,
              userEditedClaim: reviewStatus === "edited" ? userEditedClaim ?? card.claim : null,
              updatedAt: now
            }
          : card
      )
    );
  }

  return (
    <WorkflowShell
      description="Inspect proposed attitude cards, state transitions, and source evidence."
      eyebrow="/test audit"
      title="Attitude card audit"
    >
      <Stack spacing={3}>
        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <AttitudeCardAuditTable
            cards={cards}
            onEdit={setEditingCard}
            onInspectEvidence={setInspectedCard}
            onTransition={transition}
          />
        </Paper>
        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Typography component="h2" sx={{ mb: 2 }} variant="h6">
            Evidence spans
          </Typography>
          <EvidenceSpanInspector
            evidenceSpans={
              inspectedCard
                ? evidenceSpans.filter((span) => inspectedCard.evidenceSpanIds.includes(span.id))
                : evidenceSpans
            }
          />
        </Paper>
      </Stack>
      <AttitudeCardEditDialog
        card={editingCard}
        onClose={() => setEditingCard(null)}
        onSave={(claim) => {
          if (editingCard) {
            transition(editingCard.id, "edited", claim);
            setEditingCard(null);
          }
        }}
      />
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
      reviewStatus: "proposed",
      userEditedClaim: null,
      createdAt: now,
      updatedAt: now
    }
  ];
}
