// Workspace-scoped Transfer Export App Router page.
import type { ReactNode } from "react";

import { TransferExportPage } from "../../../../../src/transfer/TransferExportPage";

interface WorkspaceTransferExportPageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders Transfer Export inside the selected workspace.
export default async function WorkspaceTransferExportPage({ params }: WorkspaceTransferExportPageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <TransferExportPage workspaceId={workspaceId} />;
}
