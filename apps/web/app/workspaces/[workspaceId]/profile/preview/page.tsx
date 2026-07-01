// Workspace-scoped Profile Preview App Router page.
import type { ReactNode } from "react";

import { ProfilePreviewPage } from "../../../../../src/profile/ProfilePreviewPage";

interface WorkspaceProfilePreviewPageProps {
  params: Promise<{
    workspaceId: string;
  }>;
  searchParams?: Promise<WorkspaceProfilePreviewSearchParams>;
}

interface WorkspaceProfilePreviewSearchParams {
  commitId?: string | string[];
  targetRoleId?: string | string[];
}

// Renders the Profile Preview dashboard inside the selected workspace.
export default async function ProfilePreviewRoutePage({ params, searchParams }: WorkspaceProfilePreviewPageProps): Promise<ReactNode> {
  const queryPromise = searchParams ?? Promise.resolve<WorkspaceProfilePreviewSearchParams>({});
  const [{ workspaceId }, query] = await Promise.all([params, queryPromise]);

  return (
    <ProfilePreviewPage
      initialCommitId={firstQueryValue(query.commitId)}
      initialTargetRoleId={firstQueryValue(query.targetRoleId)}
      workspaceId={workspaceId}
    />
  );
}

// Reads a single App Router query value while ignoring duplicate values.
function firstQueryValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
