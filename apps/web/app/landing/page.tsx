// Public Landing and Auth facade route for the Observatory visual parity sprint.

import type { ReactNode } from "react";

import { LandingAuthFacadePage } from "../../src/workspaces/LandingAuthFacadePage";

// Renders the UI-only Landing/Auth facade without creating auth state.
export default function LandingPage(): ReactNode {
  return <LandingAuthFacadePage />;
}
