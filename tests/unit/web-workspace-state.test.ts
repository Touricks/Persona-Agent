import { describe, expect, it } from "vitest";

import { defaultWorkspaceId, getWorkspaceIdValidationError, workspaceStorageKey } from "../../apps/web/app/workspace-state";

describe("web workspace state", () => {
  it("accepts valid product workspace ids", () => {
    expect(defaultWorkspaceId).toBe("ws_test");
    expect(workspaceStorageKey).toBe("persona-agent.workspaceId");
    expect(getWorkspaceIdValidationError("ws_test")).toBeUndefined();
    expect(getWorkspaceIdValidationError("ws_e2e-abc")).toBeUndefined();
  });

  it("rejects invalid product workspace ids", () => {
    expect(getWorkspaceIdValidationError("")).toBe("Workspace is required.");
    expect(getWorkspaceIdValidationError("manual")).toContain("ws_");
    expect(getWorkspaceIdValidationError("ws_bad/path")).toContain("ws_");
  });
});
