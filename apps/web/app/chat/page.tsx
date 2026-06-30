// Root-level Chat blocker page.
import type { ReactNode } from "react";

import { WorkspaceRequiredPage } from "../../src/workspaces/WorkspaceRequiredPage";

// Blocks Persona Chat access until the user selects a workspace.
export default function ChatPage(): ReactNode {
  return <WorkspaceRequiredPage surfaceName="Chat" />;
}
