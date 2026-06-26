import { demoWorkspaceFixture } from "./workspace-demo.js";

export function demoMemoryFixture(workspaceId: string) {
  const fixture = demoWorkspaceFixture(workspaceId);
  return {
    fixtureId: "memory.demo.correction-entry",
    response: fixture.memory
  };
}
