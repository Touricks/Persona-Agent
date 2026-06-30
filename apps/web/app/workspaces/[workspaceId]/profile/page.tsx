// Workspace-scoped Profile App Router page.
import type { ReactNode } from "react";

import { WorkspaceProfilePage } from "../../../../src/workspaces/WorkspaceModulePages";

interface WorkspaceProfilePageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders the profile review shell inside the selected workspace.
export default async function ProfilePage({ params }: WorkspaceProfilePageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <WorkspaceProfilePage workspaceId={workspaceId} />;
}
