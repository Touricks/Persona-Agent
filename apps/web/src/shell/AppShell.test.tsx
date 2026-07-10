// AppShell render tests for workspace identity and account footer behavior.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test } from "vitest";
import { AppShell, LanguageSwitcherWithBuildWarning } from "./AppShell";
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

// The warning badge loads its findings in a mount effect and renders null until they arrive, so a
// static server render never emits it (no spurious amber flash). Its lit-up rendering, deep-link href,
// and mount-time lookup are covered in ProfileBuildWarningBadge.test.tsx.
test("workspace shell mounts the language switcher region without a server-rendered warning badge", () => {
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

// AppShell resolves the badge run id once and passes it down; the footer cluster renders it beside the
// language switcher. With the run id injected, the wiring is statically assertable without a mount effect.
test("sidebar footer renders the build-warning badge beside the language switcher when a run id resolves (desktop)", () => {
  const html = renderToStaticMarkup(
    <LanguageSwitcherWithBuildWarning buildWarningRunId="profile_build_run_latest" workspaceId="workspace_shell_test" />
  );

  expect(html).toContain('data-testid="language-switcher"');
  expect(html).toContain('data-testid="build-warning-badge"');
  expect(html).toContain("/workspaces/workspace_shell_test/trace/profile-build/profile_build_run_latest");
});

test("mobile nav footer renders the build-warning badge beside the compact language switcher when a run id resolves", () => {
  const html = renderToStaticMarkup(
    <LanguageSwitcherWithBuildWarning buildWarningRunId="profile_build_run_latest" compact workspaceId="workspace_shell_test" />
  );

  expect(html).toContain('data-testid="language-switcher"');
  expect(html).toContain('data-testid="build-warning-badge"');
});

test("footer cluster omits the badge in workspace scope when no run resolved findings", () => {
  const html = renderToStaticMarkup(
    <LanguageSwitcherWithBuildWarning buildWarningRunId={undefined} workspaceId="workspace_shell_test" />
  );

  expect(html).toContain('data-testid="language-switcher"');
  expect(html).not.toContain('data-testid="build-warning-badge"');
});
