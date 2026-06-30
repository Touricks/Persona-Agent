// Import page render tests for the PersonaMemory workbench.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import ImportPage from "../../app/import/page";
import HomePage from "../../app/page";
import TracePage from "../../app/trace/page";
import type { Workspace, WorkspaceSummary } from "@persona-memory/contracts";
import { ImportConversationPage, ImportResultPanel } from "./ImportConversationPage";
import type { ImportSubmissionResult } from "./import-client";
import { WorkbenchLandingPage } from "../workspaces/WorkbenchLandingPage";
import { WorkspaceControlPage } from "../workspaces/WorkspaceControlPage";

test("root renders Workbench Landing instead of Workspace Control", () => {
  const html = renderToStaticMarkup(<HomePage />);

  expect(html).toContain("PersonaMemory Workbench");
  expect(html).toContain("Loading workspaces");
  expect(html).not.toContain("Workspace Control");
});

test("empty workbench state shows Create Workspace CTA", () => {
  const html = renderToStaticMarkup(<WorkbenchLandingPage initialState={{ status: "ready", workspaces: [] }} />);

  expect(html).toContain("Create Workspace");
  expect(html).toContain("No workspaces yet");
});

test("workspace catalog displays workspace identity and timestamps", () => {
  const html = renderToStaticMarkup(<WorkbenchLandingPage initialState={{ status: "ready", workspaces: [workspaceSummary()] }} />);

  expect(html).toContain("Web Test Workspace");
  expect(html).toContain("workspace_web_test");
  expect(html).toContain("2026-06-30T08:00:00.000Z");
  expect(html).toContain("2026-06-30T08:15:00.000Z");
  expect(html).toContain("2026-06-30T08:30:00.000Z");
  expect(html).toContain("/workspaces/workspace_web_test");
});

test("import page renders file upload and raw text form controls", () => {
  const html = renderToStaticMarkup(<ImportConversationPage workspaceId="workspace_web_test" />);

  expect(html).toContain("Import Conversation");
  expect(html).toContain("Upload file");
  expect(html).toContain("Paste raw text");
  expect(html).toContain("Source format");
});

test("root-level import page blocks import without workspace id", () => {
  const html = renderToStaticMarkup(<ImportPage />);

  expect(html).toContain("Select a workspace first");
  expect(html).not.toContain("Import source");
  expect(html).not.toContain("Paste raw text");
});

test("workspace detail renders Workspace Control and scoped module links", () => {
  const html = renderToStaticMarkup(
    <WorkspaceControlPage initialState={{ status: "ready", workspace: workspace() }} workspaceId="workspace_web_test" />
  );

  expect(html).toContain("Workspace Control");
  expect(html).toContain("/workspaces/workspace_web_test/import");
  expect(html).toContain("/workspaces/workspace_web_test/roles");
  expect(html).toContain("/workspaces/workspace_web_test/profile");
  expect(html).toContain("/workspaces/workspace_web_test/chat");
  expect(html).toContain("/workspaces/workspace_web_test/trace");
});

test("import result panel renders successful import metadata and next actions", () => {
  const html = renderToStaticMarkup(<ImportResultPanel result={successResult()} />);

  expect(html).toContain("Import complete");
  expect(html).toContain("source_web_test");
  expect(html).toContain("feishu_input.txt");
  expect(html).toContain("12 canonical messages");
  expect(html).toContain("Go to Roles");
  expect(html).toContain("/workspaces/workspace_web_test/roles");
});

test("import result panel renders dependency errors clearly", () => {
  const html = renderToStaticMarkup(
    <ImportResultPanel
      result={{
        status: "error",
        errorCode: "API_DEPENDENCY_MISSING",
        message: "Source import service is not configured.",
        statusCode: 503
      }}
    />
  );

  expect(html).toContain("API dependency missing");
  expect(html).toContain("API_DEPENDENCY_MISSING");
  expect(html).toContain("Source import service is not configured.");
});

test("trace page does not expose the import form", () => {
  const html = renderToStaticMarkup(<TracePage />);

  expect(html).not.toContain("Upload file");
  expect(html).not.toContain("Paste raw text");
  expect(html).not.toContain("Import source");
});

// Builds a successful import state fixture for render tests.
function successResult(): ImportSubmissionResult {
  return {
    status: "success",
    workspaceId: "workspace_web_test",
    importResponse: {
      sourceDocument: {
        id: "source_web_test",
        workspaceId: "workspace_web_test",
        sourceKind: "uploaded_conversation",
        filename: "feishu_input.txt",
        rawTextHash: "sha256:test",
        retentionPolicy: "discard_after_successful_merge",
        parseStatus: "parsed",
        lifecycleStatus: "staged",
        createdAt: "2026-06-30T08:00:00.000Z"
      },
      speakerCount: 2,
      canonicalMessageCount: 12,
      storageUri: "artifact://local/workspaces/workspace_web_test/sources/source_web_test/feishu_input.txt",
      importQuality: {
        id: "quality_web_test",
        workspaceId: "workspace_web_test",
        sourceDocumentId: "source_web_test",
        report: {
          format: "feishu_text",
          status: "parsed",
          messageCount: 12,
          speakerCount: 2,
          warnings: []
        },
        createdAt: "2026-06-30T08:00:00.000Z"
      }
    }
  };
}

// Builds a workspace fixture for render tests.
function workspace(): Workspace {
  return {
    id: "workspace_web_test",
    displayName: "Web Test Workspace",
    createdAt: "2026-06-30T08:00:00.000Z",
    updatedAt: "2026-06-30T08:15:00.000Z",
    lastActivityAt: "2026-06-30T08:30:00.000Z"
  };
}

// Builds a workspace summary fixture for catalog render tests.
function workspaceSummary(): WorkspaceSummary {
  return {
    ...workspace(),
    counts: {
      sourceDocumentCount: 1,
      workspaceRoleCount: 2,
      profileBuildRunCount: 3,
      chatSessionCount: 4
    }
  };
}
