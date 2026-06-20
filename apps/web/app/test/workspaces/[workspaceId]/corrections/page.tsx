"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Paper } from "@mui/material";
import type { CorrectionGuidance } from "@persona-agent/contracts";
import { CorrectionGuidanceManager, WorkflowShell } from "@persona-agent/ui";

const now = "2026-06-20T10:00:00.000Z";

export default function TestCorrectionsPage() {
  const params = useParams<{ workspaceId: string }>();
  const initialCorrections = useMemo(() => seedCorrections(params.workspaceId), [params.workspaceId]);
  const [corrections, setCorrections] = useState<CorrectionGuidance[]>(initialCorrections);

  return (
    <WorkflowShell
      description="Inspect and revoke active correction guidance."
      eyebrow="/test corrections"
      title="Correction guidance"
    >
      <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
        <CorrectionGuidanceManager
          corrections={corrections}
          onRevoke={(correctionId) =>
            setCorrections((current) =>
              current.map((correction) =>
                correction.id === correctionId ? { ...correction, status: "revoked", updatedAt: now } : correction
              )
            )
          }
        />
      </Paper>
    </WorkflowShell>
  );
}

function seedCorrections(workspaceId: string): CorrectionGuidance[] {
  return [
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
}
