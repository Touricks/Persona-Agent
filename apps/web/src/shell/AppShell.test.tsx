// AppShell render tests for workspace identity and account footer behavior.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test } from "vitest";
import { AppShell, workspaceShellLayoutContract } from "./AppShell";
import { getWorkspaceShellReadModel } from "./read-model";
import {
  clearWorkspaceShellIdentityCache,
  writeWorkspaceShellIdentity
} from "../workspaces/workspace-shell-cache";

beforeEach(() => {
  clearWorkspaceShellIdentityCache();
});

test("workspace shell renders the provided workspace name and account footer", () => {
  const html = renderToStaticMarkup(
    <AppShell activeRoute="chat" workspaceDisplayName="Local Test Workspace" workspaceId="workspace_shell_test">
      <main>Chat content</main>
    </AppShell>
  );

  expect(html).toContain("Local Test Workspace");
  // Session state loads client-side after mount; a static-server render shows the pre-session-load fallback.
  expect(html).toContain("Signed out");
  expect(html).toContain("Log out");
  expect(html).not.toContain("Workspace Observatory");
});

test("workspace shell renders the PersonaHub wordmark with no Observatory badge", () => {
  const html = renderToStaticMarkup(
    <AppShell activeRoute="chat" workspaceDisplayName="Local Test Workspace" workspaceId="workspace_shell_test">
      <main>Chat content</main>
    </AppShell>
  );

  expect(html).toContain("PersonaHub");
  expect(html).not.toContain("Observatory");
});

test("catalog shell (no workspace selected) renders a brand mark and a working logout control", () => {
  const html = renderToStaticMarkup(
    <AppShell activeRoute="workbench">
      <main>Workbench content</main>
    </AppShell>
  );

  expect(html).toContain("PersonaHub");
  expect(html).toContain("Log out");
  expect(html).not.toContain("Observatory");
  expect(html).toContain("Workbench content");
});

test("workspace shell read model leaves the workspace name undefined before the workspace read model arrives", () => {
  const readModel = getWorkspaceShellReadModel({ workspaceId: "workspace_shell_test" });

  expect(readModel.workspaceName).toBeUndefined();
});

test("workspace shell read model carries the newest active profile commit number", () => {
  const withHead = getWorkspaceShellReadModel({
    workspaceId: "workspace_shell_test",
    activeProfile: { commitNumber: 4, targetRoleDisplayName: "Alice", activeHeadCount: 1 }
  });
  const withoutHead = getWorkspaceShellReadModel({ workspaceId: "workspace_shell_test" });

  expect(withHead.activeProfileCommitNumber).toBe(4);
  expect(withoutHead.activeProfileCommitNumber).toBeUndefined();
});

test("workspace shell renders the active profile line under the workspace name", () => {
  const html = renderToStaticMarkup(
    <AppShell activeRoute="chat" workspaceDisplayName="Local Test" workspaceId="workspace_shell_test">
      <main>Chat content</main>
    </AppShell>
  );

  expect(html).toContain("No profile version yet");
});

test("workspace shell seeds the cached identity on the first frame with no flash", () => {
  // Static rendering never runs the revalidate effect, so this proves the pre-effect first frame
  // shows the cached name and profile commit directly from the render-time cache read.
  writeWorkspaceShellIdentity("workspace_shell_test", {
    displayName: "Cached Workspace",
    activeProfile: { commitNumber: 7, targetRoleDisplayName: "Alice", activeHeadCount: 1 }
  });

  const html = renderToStaticMarkup(
    <AppShell activeRoute="chat" workspaceId="workspace_shell_test">
      <main>Chat content</main>
    </AppShell>
  );

  expect(html).toContain("Cached Workspace");
  expect(html).toContain("Profile commit #7");
  expect(html).not.toContain("Loading workspace");
});

test("workspace shell falls back to the loading label on a first visit with an empty cache", () => {
  const html = renderToStaticMarkup(
    <AppShell activeRoute="chat" workspaceId="workspace_shell_first_visit">
      <main>Chat content</main>
    </AppShell>
  );

  expect(html).toContain("Loading workspace");
});

test("mobile workspace navigation stays in layout flow instead of relying on a guessed top offset", () => {
  const html = renderToStaticMarkup(
    <AppShell activeRoute="trace" workspaceDisplayName="Local Test Workspace" workspaceId="workspace_shell_test">
      <main>Trace content</main>
    </AppShell>
  );

  expect(workspaceShellLayoutContract).toEqual({
    frameFlexDirection: { xs: "column", md: "row" },
    mainHeight: { xs: "auto", md: "100%" },
    mainPaddingY: { xs: 2.5, md: 4.5 },
    mobileNavPosition: "relative"
  });
  expect(html).toContain('data-testid="workspace-shell-frame"');
  expect(html).toContain('data-testid="mobile-workspace-nav"');
  expect(html).toContain("Trace content");
});

// The sidebar build-warning badge was removed (093): quote_mismatch rejections are the verification
// layer's normal corrective output, so an always-on amber signal carried no discriminative value. The
// language switcher still renders; the badge testid must never appear.
test("workspace shell mounts the language switcher region without a warning badge", () => {
  const html = renderToStaticMarkup(
    <AppShell activeRoute="chat" workspaceDisplayName="Local Test" workspaceId="workspace_shell_test">
      <main>Chat content</main>
    </AppShell>
  );

  expect(html).toContain('data-testid="language-switcher"');
  expect(html).not.toContain('data-testid="build-warning-badge"');
});

test("catalog shell (no workspace selected) never wires the workspace warning badge", () => {
  const html = renderToStaticMarkup(
    <AppShell activeRoute="workbench">
      <main>Workbench content</main>
    </AppShell>
  );

  expect(html).toContain('data-testid="language-switcher"');
  expect(html).not.toContain('data-testid="build-warning-badge"');
});
