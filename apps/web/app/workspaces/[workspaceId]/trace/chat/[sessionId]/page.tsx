// Workspace-scoped Persona Chat session Trace Console detail page.
import type { ReactNode } from "react";

import { TraceConsoleChatDetailView } from "../../../../../../src/trace/TraceConsoleChatDetailView";
import { resolveTraceConsoleRequestHeaders, resolveTraceConsoleWebBaseUrl } from "../../../../../../src/trace/trace-page-base-url";
import { getTraceConsoleChatSessionDetail } from "../../../../../../src/trace/trace-console-client";

interface WorkspaceChatSessionTracePageProps {
  params: Promise<{
    sessionId: string;
    workspaceId: string;
  }>;
}

// Renders the read-only Persona Chat session trace detail route.
export default async function WorkspaceChatSessionTracePage({ params }: WorkspaceChatSessionTracePageProps): Promise<ReactNode> {
  const { sessionId, workspaceId } = await params;
  const state = await getTraceConsoleChatSessionDetail(workspaceId, sessionId, { apiBaseUrl: await resolveTraceConsoleWebBaseUrl(),
    requestHeaders: await resolveTraceConsoleRequestHeaders() });

  return <TraceConsoleChatDetailView detailLevel="session" sessionId={sessionId} state={state} workspaceId={workspaceId} />;
}
