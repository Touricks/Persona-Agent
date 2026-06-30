// Workspace-scoped Roles App Router page.
import type { ReactNode } from "react";

import { WorkspaceRolesPage } from "../../../../src/workspaces/WorkspaceModulePages";

interface WorkspaceRolesPageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders the role registry shell inside the selected workspace.
export default async function RolesPage({ params }: WorkspaceRolesPageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <WorkspaceRolesPage workspaceId={workspaceId} />;
}
