// Workspace detail App Router page.
import type { ReactNode } from "react";

import { WorkspaceControlPage } from "../../../src/workspaces/WorkspaceControlPage";

interface WorkspacePageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders Workspace Control for the selected route-param workspace.
export default async function WorkspacePage({ params }: WorkspacePageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <WorkspaceControlPage workspaceId={workspaceId} />;
}
