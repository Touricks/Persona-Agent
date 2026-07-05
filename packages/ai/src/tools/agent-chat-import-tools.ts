// Registered tool surface for explicit agent chat transcript import.
import type { ToolSurfaceEntry } from "../types";
import { workflowTool } from "./factories";

export const agentChatImportToolSurfaces = [
  workflowTool(
    "agent_chat.import.v1",
    "import_agent_chat_transcript",
    "schema.agent_chat.import.input.v1",
    "schema.agent_chat.import.output.v1",
    "provider-surface.agentChatImportOutput",
    "redacted_payload",
    ["agent_chat_import", "admin"]
  )
] as const satisfies readonly ToolSurfaceEntry[];
