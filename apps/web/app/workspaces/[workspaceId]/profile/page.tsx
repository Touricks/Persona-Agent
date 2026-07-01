// Workspace-scoped Profile App Router page.
import type { ReactNode } from "react";

import { ProfileBuildPage } from "../../../../src/profile/ProfileBuildPage";

interface WorkspaceProfilePageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders the Profile Build page inside the selected workspace.
export default async function ProfilePage({ params }: WorkspaceProfilePageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <ProfileBuildPage workspaceId={workspaceId} />;
}
