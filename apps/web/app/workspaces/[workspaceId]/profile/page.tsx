// Workspace-scoped Profile compatibility App Router page.
import type { ReactNode } from "react";

import { ProfileRouteIndexPage } from "../../../../src/profile/ProfileRouteIndexPage";

interface WorkspaceProfilePageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders compatibility links for split Profile routes inside the selected workspace.
export default async function ProfilePage({ params }: WorkspaceProfilePageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <ProfileRouteIndexPage workspaceId={workspaceId} />;
}
