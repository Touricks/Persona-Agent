// Root-level Roles blocker page.
import type { ReactNode } from "react";

import { WorkspaceRequiredPage } from "../../src/workspaces/WorkspaceRequiredPage";

// Blocks role registry access until the user selects a workspace.
export default function RolesPage(): ReactNode {
  return <WorkspaceRequiredPage surfaceName="Roles" />;
}
