import { demoWorkspaceFixture } from "./workspace-demo.js";

export function demoCorrectionFixture(workspaceId: string) {
  const fixture = demoWorkspaceFixture(workspaceId);
  return {
    fixtureId: "correction.demo.boundary-guidance",
    corrections: fixture.corrections
  };
}
