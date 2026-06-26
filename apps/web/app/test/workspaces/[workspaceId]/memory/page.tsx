"use client";

import { useParams } from "next/navigation";
import { demoMemoryFixture } from "@persona-agent/ai/demo/memory-demo";
import { MemoryDocumentViewer, WorkflowShell } from "@persona-agent/ui";

export default function TestMemoryPage() {
  const params = useParams<{ workspaceId: string }>();
  return (
    <WorkflowShell
      description="Audit rendered memory document versions and source-linked entries."
      eyebrow="/test memory"
      title="Memory audit"
    >
      <MemoryDocumentViewer response={demoMemoryFixture(params.workspaceId).response} />
    </WorkflowShell>
  );
}
