"use client";

import { useParams } from "next/navigation";
import type { MemoryDocumentResponse } from "@persona-agent/contracts";
import { MemoryDocumentViewer, WorkflowShell } from "@persona-agent/ui";

const now = "2026-06-20T10:00:00.000Z";

export default function TestMemoryPage() {
  const params = useParams<{ workspaceId: string }>();
  return (
    <WorkflowShell
      description="Audit rendered memory document versions and source-linked entries."
      eyebrow="/test memory"
      title="Memory audit"
    >
      <MemoryDocumentViewer response={memoryResponse(params.workspaceId)} />
    </WorkflowShell>
  );
}

function memoryResponse(workspaceId: string): MemoryDocumentResponse {
  return {
    workflowStatus: "memory_ready",
    document: {
      id: "memdoc_1",
      workspaceId: workspaceId as MemoryDocumentResponse["document"]["workspaceId"],
      currentVersionId: "memver_1",
      status: "active",
      createdAt: now,
      updatedAt: now
    },
    version: {
      id: "memver_1",
      workspaceId: workspaceId as MemoryDocumentResponse["document"]["workspaceId"],
      memoryDocumentId: "memdoc_1",
      renderedMarkdown: "# Memory Document\n\n- (correction) State uncertainty explicitly and cite answer boundaries.",
      entryIds: ["mem_1"],
      createdAt: now
    },
    entries: [
      {
        id: "mem_1",
        workspaceId: workspaceId as MemoryDocumentResponse["document"]["workspaceId"],
        kind: "correction",
        status: "active",
        content: "State uncertainty explicitly and cite answer boundaries.",
        sourceRefs: [{ type: "correction_guidance", id: "corr_1" }],
        confidence: 0.9,
        embeddingText: "correction: State uncertainty explicitly and cite answer boundaries.",
        graphHints: [],
        createdAt: now,
        updatedAt: now
      }
    ],
    indexerMode: "noop"
  };
}
