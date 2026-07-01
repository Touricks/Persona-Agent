// Workspace-scoped Profile Preview App Router page.
import type { ReactNode } from "react";

import { ProfilePreviewPlaceholderPage } from "../../../../../src/profile/ProfilePreviewPlaceholderPage";

interface WorkspaceProfilePreviewPageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders the Phase 1 Profile Preview placeholder inside the selected workspace.
export default async function ProfilePreviewRoutePage({ params }: WorkspaceProfilePreviewPageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <ProfilePreviewPlaceholderPage workspaceId={workspaceId} />;
}
