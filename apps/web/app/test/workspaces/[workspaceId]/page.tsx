"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Paper, Stack, Typography } from "@mui/material";
import type { AttitudeCard, CardReviewStatus } from "@persona-agent/contracts";
import { demoCardAuditFixture } from "@persona-agent/ai/demo/card-demo";
import {
  AttitudeCardAuditTable,
  AttitudeCardEditDialog,
  EvidenceSpanInspector,
  WorkflowShell
} from "@persona-agent/ui";

const now = "2026-06-20T10:00:00.000Z";

export default function TestWorkspaceAuditPage() {
  const params = useParams<{ workspaceId: string }>();
  const fixture = useMemo(() => demoCardAuditFixture(params.workspaceId), [params.workspaceId]);
  const evidenceSpans = fixture.evidenceSpans;
  const [cards, setCards] = useState<AttitudeCard[]>(() => fixture.cards);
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
