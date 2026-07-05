// AppShell render tests for workspace identity and account footer behavior.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { AppShell } from "./AppShell";
import { getWorkspaceShellReadModel } from "./read-model";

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

test("workspace shell read model uses a neutral loading label before the workspace read model arrives", () => {
  const readModel = getWorkspaceShellReadModel({ workspaceId: "workspace_shell_test" });

  expect(readModel.workspaceName).toBe("Loading workspace");
});

test("workspace shell read model labels the newest active profile commit", () => {
  const withHead = getWorkspaceShellReadModel({
    workspaceId: "workspace_shell_test",
    activeProfile: { commitNumber: 4, targetRoleDisplayName: "Alice", activeHeadCount: 1 }
  });
  const withoutHead = getWorkspaceShellReadModel({ workspaceId: "workspace_shell_test" });

  expect(withHead.activeProfileLabel).toBe("Profile commit #4");
  expect(withoutHead.activeProfileLabel).toBe("No profile version yet");
});

test("workspace shell renders the active profile line under the workspace name", () => {
  const html = renderToStaticMarkup(
    <AppShell activeRoute="chat" workspaceDisplayName="Local Test" workspaceId="workspace_shell_test">
      <main>Chat content</main>
    </AppShell>
  );

  expect(html).toContain("No profile version yet");
});
