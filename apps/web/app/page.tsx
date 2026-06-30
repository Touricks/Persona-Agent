// Workbench Landing App Router page.
import type { ReactNode } from "react";

import { WorkbenchLandingPage } from "../src/workspaces/WorkbenchLandingPage";

// Renders the root workspace catalog instead of a selected workspace surface.
export default function Page(): ReactNode {
  return <WorkbenchLandingPage />;
}
