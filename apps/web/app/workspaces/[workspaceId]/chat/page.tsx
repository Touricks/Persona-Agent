// Workspace-scoped Chat App Router page.
import type { ReactNode } from "react";

import { WorkspaceChatPage } from "../../../../src/workspaces/WorkspaceModulePages";

interface WorkspaceChatPageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders the Persona Chat shell inside the selected workspace.
export default async function ChatPage({ params }: WorkspaceChatPageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <WorkspaceChatPage workspaceId={workspaceId} />;
}
