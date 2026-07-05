// Workspace-scoped Persona Chat message Trace Console detail page.
import type { ReactNode } from "react";

import { TraceConsoleChatDetailView } from "../../../../../../../src/trace/TraceConsoleChatDetailView";
import { resolveTraceConsoleRequestHeaders, resolveTraceConsoleWebBaseUrl } from "../../../../../../../src/trace/trace-page-base-url";
import { getTraceConsoleChatMessageDetail } from "../../../../../../../src/trace/trace-console-client";

interface WorkspaceChatMessageTracePageProps {
  params: Promise<{
    sessionId: string;
    userMessageId: string;
    workspaceId: string;
  }>;
}

// Renders the read-only Persona Chat message trace detail route.
export default async function WorkspaceChatMessageTracePage({ params }: WorkspaceChatMessageTracePageProps): Promise<ReactNode> {
  const { sessionId, userMessageId, workspaceId } = await params;
  const state = await getTraceConsoleChatMessageDetail(workspaceId, sessionId, userMessageId, {
    apiBaseUrl: await resolveTraceConsoleWebBaseUrl(),
    requestHeaders: await resolveTraceConsoleRequestHeaders()
  });

  return (
    <TraceConsoleChatDetailView
      detailLevel="message"
      sessionId={sessionId}
      state={state}
      userMessageId={userMessageId}
      workspaceId={workspaceId}
    />
  );
}
