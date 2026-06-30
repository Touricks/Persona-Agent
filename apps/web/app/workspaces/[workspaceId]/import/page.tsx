// Workspace-scoped Import App Router page.
import type { ReactNode } from "react";

import { ImportConversationPage } from "../../../../src/import/ImportConversationPage";

interface WorkspaceImportPageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders source import inside the selected workspace.
export default async function WorkspaceImportPage({ params }: WorkspaceImportPageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <ImportConversationPage workspaceId={workspaceId} />;
}
