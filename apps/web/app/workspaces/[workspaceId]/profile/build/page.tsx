// Workspace-scoped Profile Build App Router page.
import type { ReactNode } from "react";

import { ProfileBuildPage } from "../../../../../src/profile/ProfileBuildPage";

interface WorkspaceProfileBuildPageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders the Phase 1 Profile Build explainability page inside the selected workspace.
export default async function ProfileBuildRoutePage({ params }: WorkspaceProfileBuildPageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <ProfileBuildPage workspaceId={workspaceId} />;
}
