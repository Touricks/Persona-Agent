"use client";

import { useParams } from "next/navigation";
import type { EvidenceGap } from "@persona-agent/contracts";
import { EvidenceGapAudit, WorkflowShell } from "@persona-agent/ui";

const now = "2026-06-20T10:00:00.000Z";

export default function TestEvidenceGapPage() {
  const params = useParams<{ workspaceId: string }>();
  return (
    <WorkflowShell
      description="Audit unsupported questions that should stay outside active persona facts."
      eyebrow="/test evidence gaps"
      title="Evidence gap audit"
    >
      <EvidenceGapAudit gaps={demoGaps(params.workspaceId)} />
    </WorkflowShell>
  );
}

function demoGaps(workspaceId: string): EvidenceGap[] {
  return [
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
}
