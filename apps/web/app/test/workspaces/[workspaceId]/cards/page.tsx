"use client";

import { useMemo } from "react";
import { useParams } from "next/navigation";
import { Paper, Stack, Typography } from "@mui/material";
import { demoCardAuditFixture } from "@persona-agent/ai/demo/card-demo";
import { AttitudeCardAuditTable, LearnedPatternSummary, WorkflowShell } from "@persona-agent/ui";

export default function TestCardsComparisonPage() {
  const params = useParams<{ workspaceId: string }>();
  const fixture = useMemo(() => demoCardAuditFixture(params.workspaceId), [params.workspaceId]);

  return (
    <WorkflowShell
      description="Compare compact standard summary output against card-level audit records."
      eyebrow="/test comparison"
      title="Summary to card comparison"
    >
      <Stack spacing={3}>
        <LearnedPatternSummary onDisableCard={() => undefined} summary={fixture.summary} />
        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Typography component="h2" sx={{ mb: 2 }} variant="h6">
            Card-level records
          </Typography>
          <AttitudeCardAuditTable
            cards={fixture.cards}
            onEdit={() => undefined}
            onInspectEvidence={() => undefined}
            onTransition={() => undefined}
          />
        </Paper>
      </Stack>
    </WorkflowShell>
  );
}
