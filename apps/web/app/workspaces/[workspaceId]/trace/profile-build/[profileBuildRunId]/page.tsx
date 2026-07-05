// Workspace-scoped Profile Build Trace Console detail page.
import type { ReactNode } from "react";

import { TraceConsoleProfileBuildDetailView } from "../../../../../../src/trace/TraceConsoleProfileBuildDetailView";
import { resolveTraceConsoleRequestHeaders, resolveTraceConsoleWebBaseUrl } from "../../../../../../src/trace/trace-page-base-url";
import { getTraceConsoleProfileBuildDetail } from "../../../../../../src/trace/trace-console-client";

export const dynamic = "force-dynamic";

interface WorkspaceProfileBuildTracePageProps {
  params: Promise<{
    profileBuildRunId: string;
    workspaceId: string;
  }>;
}

// Renders the read-only Profile Build trace detail route.
export default async function WorkspaceProfileBuildTracePage({ params }: WorkspaceProfileBuildTracePageProps): Promise<ReactNode> {
  const { profileBuildRunId, workspaceId } = await params;
  const state = await getTraceConsoleProfileBuildDetail(workspaceId, profileBuildRunId, {
    apiBaseUrl: await resolveTraceConsoleWebBaseUrl(),
    requestHeaders: await resolveTraceConsoleRequestHeaders()
  });

  return (
    <TraceConsoleProfileBuildDetailView
      profileBuildRunId={profileBuildRunId}
      state={state}
      workspaceId={workspaceId}
    />
  );
}
