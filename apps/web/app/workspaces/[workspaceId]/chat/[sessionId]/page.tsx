// Workspace-scoped Persona Chat deep-linked conversation App Router page.
import type { ReactNode } from "react";

import { PersonaChatPage } from "../../../../../src/chat/PersonaChatPage";

interface WorkspaceChatSessionPageProps {
  params: Promise<{
    sessionId: string;
    workspaceId: string;
  }>;
}

// Renders the shared Persona Chat page preselected to one conversation.
export default async function ChatSessionPage({ params }: WorkspaceChatSessionPageProps): Promise<ReactNode> {
  const { sessionId, workspaceId } = await params;

  return <PersonaChatPage initialSessionId={sessionId} workspaceId={workspaceId} />;
}
