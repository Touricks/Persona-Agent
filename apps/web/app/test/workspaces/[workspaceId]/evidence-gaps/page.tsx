"use client";

import { useParams } from "next/navigation";
import { demoEvidenceGapFixture } from "@persona-agent/ai/demo/evidence-gap-demo";
import { EvidenceGapAudit, WorkflowShell } from "@persona-agent/ui";

export default function TestEvidenceGapPage() {
  const params = useParams<{ workspaceId: string }>();
  return (
    <WorkflowShell
      description="Audit unsupported questions that should stay outside active persona facts."
      eyebrow="/test evidence gaps"
      title="Evidence gap audit"
    >
      <EvidenceGapAudit gaps={demoEvidenceGapFixture(params.workspaceId).gaps} />
    </WorkflowShell>
  );
}
