// URL-addressable canonical workspace model-call Trace detail.
import type { ReactNode } from "react";

import { WorkspaceModelCallDetailView } from "../../../../../../src/trace/WorkspaceModelCallDetailView";
import { resolveWorkspaceModelCallRequestHeaders, resolveWorkspaceModelCallWebBaseUrl } from "../../../../../../src/trace/workspace-model-call-page-request";
import { getWorkspaceModelCall } from "../../../../../../src/trace/workspace-model-call-client";

export const dynamic = "force-dynamic";

interface WorkspaceModelCallDetailPageProps {
  params: Promise<{ modelCallId: string; workspaceId: string }>;
}

export default async function WorkspaceModelCallDetailPage({ params }: WorkspaceModelCallDetailPageProps): Promise<ReactNode> {
  const { modelCallId, workspaceId } = await params;
  const state = await getWorkspaceModelCall(workspaceId, modelCallId, {
    apiBaseUrl: await resolveWorkspaceModelCallWebBaseUrl(),
    requestHeaders: await resolveWorkspaceModelCallRequestHeaders()
  });

  return <WorkspaceModelCallDetailView initialState={state} modelCallId={modelCallId} workspaceId={workspaceId} />;
}
