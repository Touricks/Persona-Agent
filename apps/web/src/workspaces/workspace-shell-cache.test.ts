// Unit tests for the workspace shell identity cache merge and invalidation semantics.
import { beforeEach, expect, test } from "vitest";
import {
  clearWorkspaceShellIdentityCache,
  invalidateWorkspaceShellIdentity,
  readWorkspaceShellIdentity,
  updateWorkspaceShellDisplayName,
  writeWorkspaceShellIdentity
} from "./workspace-shell-cache";

beforeEach(() => {
  clearWorkspaceShellIdentityCache();
});

test("read returns undefined for an unseeded workspace", () => {
  expect(readWorkspaceShellIdentity("workspace_missing")).toBeUndefined();
});

test("write then read returns the whole identity object", () => {
  writeWorkspaceShellIdentity("workspace_a", {
    displayName: "Alpha",
    activeProfile: { commitNumber: 2, targetRoleDisplayName: "Alice", activeHeadCount: 1 }
  });

  expect(readWorkspaceShellIdentity("workspace_a")).toEqual({
    displayName: "Alpha",
    activeProfile: { commitNumber: 2, targetRoleDisplayName: "Alice", activeHeadCount: 1 }
  });
});

test("display-name update merges, preserving the existing active profile", () => {
  writeWorkspaceShellIdentity("workspace_a", {
    displayName: "Alpha",
    activeProfile: { commitNumber: 2, targetRoleDisplayName: "Alice", activeHeadCount: 1 }
  });

  updateWorkspaceShellDisplayName("workspace_a", "Alpha Renamed");

  expect(readWorkspaceShellIdentity("workspace_a")).toEqual({
    displayName: "Alpha Renamed",
    activeProfile: { commitNumber: 2, targetRoleDisplayName: "Alice", activeHeadCount: 1 }
  });
});

test("display-name update seeds a name-only entry when none exists", () => {
  updateWorkspaceShellDisplayName("workspace_b", "Beta");

  expect(readWorkspaceShellIdentity("workspace_b")).toEqual({ displayName: "Beta" });
});

test("invalidate drops the cached identity", () => {
  writeWorkspaceShellIdentity("workspace_a", { displayName: "Alpha" });

  invalidateWorkspaceShellIdentity("workspace_a");

  expect(readWorkspaceShellIdentity("workspace_a")).toBeUndefined();
});
