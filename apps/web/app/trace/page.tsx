// Root-level Trace blocker page.
import type { ReactNode } from "react";

import { WorkspaceRequiredPage } from "../../src/workspaces/WorkspaceRequiredPage";

// Blocks Trace Console access until the user selects a workspace.
export default function TracePage(): ReactNode {
  return <WorkspaceRequiredPage surfaceName="Trace Console" />;
}
