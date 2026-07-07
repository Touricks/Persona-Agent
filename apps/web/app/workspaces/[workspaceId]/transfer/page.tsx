// Workspace-scoped Transfer index App Router page (compatibility links only).
import type { ReactNode } from "react";

import { TransferRouteIndexPage } from "../../../../src/transfer/TransferRouteIndexPage";

interface WorkspaceTransferPageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders the Transfer route index inside the selected workspace.
export default async function WorkspaceTransferPage({ params }: WorkspaceTransferPageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <TransferRouteIndexPage workspaceId={workspaceId} />;
}
