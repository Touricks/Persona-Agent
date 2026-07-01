// Workspace-scoped Persona Chat session detail App Router page.
import type { ReactNode } from "react";

import { PersonaChatSessionPage } from "../../../../../src/chat/PersonaChatSessionPage";

interface WorkspaceChatSessionPageProps {
  params: Promise<{
    sessionId: string;
    workspaceId: string;
  }>;
}

// Renders the durable Persona Chat session page inside the selected workspace.
export default async function ChatSessionPage({ params }: WorkspaceChatSessionPageProps): Promise<ReactNode> {
  const { sessionId, workspaceId } = await params;

  return <PersonaChatSessionPage sessionId={sessionId} workspaceId={workspaceId} />;
}
