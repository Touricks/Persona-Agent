import { demoWorkspaceFixture } from "./workspace-demo.js";

export function demoEvidenceGapFixture(workspaceId: string) {
  const fixture = demoWorkspaceFixture(workspaceId);
  return {
    fixtureId: "evidence-gap.demo.unsupported-weather",
    gaps: fixture.evidenceGaps
  };
}
