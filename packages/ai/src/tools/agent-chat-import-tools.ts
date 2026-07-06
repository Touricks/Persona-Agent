// Registered tool surfaces for explicit agent chat transcript import: the workflow-control import
// tool plus the provider-backed session summary face the import path calls to build episodic memory.
import type { ToolSurfaceEntry } from "../types";
import { providerTool, workflowTool } from "./factories";

export const agentChatImportToolSurfaces = [
  workflowTool(
    "agent_chat.import.v1",
    "import_agent_chat_transcript",
    "schema.agent_chat.import.input.v1",
    "schema.agent_chat.import.output.v1",
    "provider-surface.agentChatImportOutput",
    "redacted_payload",
    ["agent_chat_import", "admin"]
  ),
  providerTool(
    "persona.chat_session.summarize.v1",
    "summarize_chat_session",
    "schema.persona.chat_session.summarize.input.v1",
    "schema.persona.chat_session.summarize.output.v1",
    "provider-surface.chatSessionSummarizeOutput",
    "prompt.persona.chat_session.summarize.v1",
    ["agent_chat_import", "admin"]
  )
] as const satisfies readonly ToolSurfaceEntry[];
