// Root-level Profile blocker page.
import type { ReactNode } from "react";

import { WorkspaceRequiredPage } from "../../src/workspaces/WorkspaceRequiredPage";

// Blocks profile review access until the user selects a workspace.
export default function ProfilePage(): ReactNode {
  return <WorkspaceRequiredPage surfaceName="Profile" />;
}
