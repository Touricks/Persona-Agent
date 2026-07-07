// Workspace-scoped Transfer Import App Router page.
import type { ReactNode } from "react";

import { TransferImportPage } from "../../../../../src/transfer/TransferImportPage";

interface WorkspaceTransferImportPageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders Transfer Import inside the selected workspace.
export default async function WorkspaceTransferImportPage({ params }: WorkspaceTransferImportPageProps): Promise<ReactNode> {
  const { workspaceId } = await params;

  return <TransferImportPage workspaceId={workspaceId} />;
}
