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
  expect(html).toContain("Alex Rivera");
  expect(html).toContain("alex.rivera@gmail.com");
  expect(html).toContain("/landing");
  expect(html).not.toContain("Workspace Observatory");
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
