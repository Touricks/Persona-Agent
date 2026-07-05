// Workspace-scoped Trace Console App Router page.
import type { ReactNode } from "react";

import { TraceConsoleWorkspaceView } from "../../../../src/trace/TraceConsoleWorkspaceView";
import { resolveTraceConsoleRequestHeaders, resolveTraceConsoleWebBaseUrl } from "../../../../src/trace/trace-page-base-url";
import { getTraceConsoleOverview } from "../../../../src/trace/trace-console-client";

export const dynamic = "force-dynamic";

interface WorkspaceTracePageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders the workspace Trace Console route from Product API read models.
export default async function WorkspaceTracePage({ params }: WorkspaceTracePageProps): Promise<ReactNode> {
  const { workspaceId } = await params;
  const state = await getTraceConsoleOverview(workspaceId, { apiBaseUrl: await resolveTraceConsoleWebBaseUrl(),
    requestHeaders: await resolveTraceConsoleRequestHeaders() });

  return <TraceConsoleWorkspaceView workspaceId={workspaceId} state={state} />;
}
