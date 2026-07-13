// Workspace-scoped canonical model-call Trace timeline.
import type { ReactNode } from "react";

import { WorkspaceModelCallTimelineView } from "../../../../src/trace/WorkspaceModelCallTimelineView";
import { resolveWorkspaceModelCallRequestHeaders, resolveWorkspaceModelCallWebBaseUrl } from "../../../../src/trace/workspace-model-call-page-request";
import { listWorkspaceModelCalls } from "../../../../src/trace/workspace-model-call-client";

export const dynamic = "force-dynamic";

interface WorkspaceTracePageProps {
  params: Promise<{
    workspaceId: string;
  }>;
}

// Renders the model-only workspace Trace route from canonical metadata.
export default async function WorkspaceTracePage({ params }: WorkspaceTracePageProps): Promise<ReactNode> {
  const { workspaceId } = await params;
  const state = await listWorkspaceModelCalls(workspaceId, {}, {
    apiBaseUrl: await resolveWorkspaceModelCallWebBaseUrl(),
    requestHeaders: await resolveWorkspaceModelCallRequestHeaders()
  });

  return <WorkspaceModelCallTimelineView initialState={state} workspaceId={workspaceId} />;
}
