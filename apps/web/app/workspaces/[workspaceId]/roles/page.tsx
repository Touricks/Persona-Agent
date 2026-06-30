// Workspace-scoped Roles App Router page.
import type { ReactNode } from "react";

import { RoleRegistryPage } from "../../../../src/roles/RoleRegistryPage";

interface WorkspaceRolesPageProps {
  params: Promise<{
    workspaceId: string;
  }>;
  searchParams: Promise<{
    sourceDocumentId?: string;
  }>;
}

// Renders the data-backed role registry inside the selected workspace.
export default async function RolesPage({ params, searchParams }: WorkspaceRolesPageProps): Promise<ReactNode> {
  const { workspaceId } = await params;
  const { sourceDocumentId } = await searchParams;

  return <RoleRegistryPage initialSourceDocumentId={sourceDocumentId} workspaceId={workspaceId} />;
}
