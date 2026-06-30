// Root-level Import blocker page.
import type { ReactNode } from "react";

import { WorkspaceRequiredPage } from "../../src/workspaces/WorkspaceRequiredPage";

// Blocks source import until the user selects a workspace.
export default function ImportPage(): ReactNode {
  return <WorkspaceRequiredPage surfaceName="Import" />;
}
