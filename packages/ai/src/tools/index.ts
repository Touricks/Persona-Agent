// Assembles the ordered tool surface registry from per-domain tool modules.
import type { ToolSurfaceEntry } from "../types";
import { agentChatImportToolSurfaces } from "./agent-chat-import-tools";
import { personaChatToolSurfaces } from "./persona-chat-tools";
import { profileBuildToolSurfaces } from "./profile-build-tools";

export const toolSurfaces = [
  ...profileBuildToolSurfaces,
  ...personaChatToolSurfaces,
  ...agentChatImportToolSurfaces
] as const satisfies readonly ToolSurfaceEntry[];
