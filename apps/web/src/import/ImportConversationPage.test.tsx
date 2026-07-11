// Import page render tests for the PersonaMemory workbench.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import ImportPage from "../../app/import/page";
import RootPage from "../../app/page";
import TracePage from "../../app/trace/page";
import WorkbenchPage from "../../app/workbench/page";
import type { Workspace, WorkspaceHomeSummary, WorkspaceSummary } from "@persona-memory/contracts";
import { formatLocalDate } from "../i18n/datetime";
import { CanonicalConversionGuide, ImportConversationPage, ImportResultPanel } from "./ImportConversationPage";
import { buildCanonicalFixItPrompt, CANONICAL_CONVERSION_PROMPT } from "./canonical-conversion-prompt";
import type { ImportSubmissionResult } from "./import-client";
import {
  BulkDeleteConfirmationContent,
  DeleteWorkspaceConfirmationContent,
  getSelectedWorkspaces,
  selectAllWorkspaceIds,
  toggleWorkspaceSelection,
  WorkbenchLandingPage
} from "../workspaces/WorkbenchLandingPage";
import { WorkspaceControlPage } from "../workspaces/WorkspaceControlPage";

test("root renders a redirect fallback instead of Workbench Landing", () => {
  const html = renderToStaticMarkup(<RootPage />);

  expect(html).toContain("Redirecting");
  expect(html).not.toContain("Your workspaces");
});

test("workbench route renders Workbench Landing instead of Workspace Control", () => {
  const html = renderToStaticMarkup(<WorkbenchPage />);

  expect(html).toContain("Your workspaces");
  expect(html).toContain("New workspace");
  expect(html).not.toContain("Refresh workspaces");
  expect(html).not.toContain("Workspace Control");
});

test("empty workbench state shows Create Workspace CTA without the decorative PE avatar", () => {
  const html = renderToStaticMarkup(<WorkbenchLandingPage initialState={{ status: "ready", workspaces: [] }} />);

  expect(html).toContain("New workspace");
  expect(html).toContain("Create your first workspace");
  expect(html).not.toContain(">PE<");
});

test("workspace catalog displays workspace identity and timestamps", () => {
  const html = renderToStaticMarkup(<WorkbenchLandingPage initialState={{ status: "ready", workspaces: [workspaceSummary()] }} />);

  expect(html).toContain("Web Test Workspace");
  expect(html).toContain("Profile commit #2");
  expect(html).toContain("1 persona");
  expect(html).not.toContain("2 roles");
  expect(html).not.toContain(">Workspace constellation<");
  // Dates render in the runtime's local timezone and current app language, so derive the expected
  // strings from the same shared formatter rather than pinning a machine-timezone-dependent literal.
  const summary = workspaceSummary();
  expect(html).toContain(`Created ${formatLocalDate(summary.createdAt)}`);
  expect(html).toContain(`Edited ${formatLocalDate(summary.updatedAt)}`);
  expect(html).toContain("/workspaces/workspace_web_test");
  expect(html).not.toContain(">ready<");
});

test("workspace catalog renders explicit empty profile state without active head data", () => {
  const html = renderToStaticMarkup(
    <WorkbenchLandingPage initialState={{ status: "ready", workspaces: [{ ...workspaceSummary(), activeProfile: undefined }] }} />
  );

  expect(html).toContain("No active profile");
  expect(html).not.toContain("Profile commit #");
});

test("workspace catalog renders selection entry point and workspace actions", () => {
  const html = renderToStaticMarkup(<WorkbenchLandingPage initialState={{ status: "ready", workspaces: [workspaceSummary()] }} />);

  expect(html).toContain("Select");
  expect(html).toContain('data-testid="workspace-card-action-workspace_web_test"');
  expect(html).toContain('href="/workspaces/workspace_web_test"');
  expect(html).toContain('data-testid="workspace-actions-workspace_web_test"');
  expect(html).not.toContain('data-testid="workspace-enter-workspace_web_test"');
  expect(html).not.toContain('data-testid="workspace-rename-workspace_web_test"');
  expect(html).not.toContain('data-testid="workspace-delete-workspace_web_test"');
  expect(html).not.toContain("Enter workspace Web Test Workspace");
  expect(html).not.toContain("Select workspace Web Test Workspace");
});

test("workspace selection helpers toggle select all and clear selection state", () => {
  const workspaces = [workspaceSummary(), workspaceSummary("workspace_web_second", "Second Workspace")];
  const selectedOnce = toggleWorkspaceSelection([], "workspace_web_test");
  const selectedTwice = toggleWorkspaceSelection(selectedOnce, "workspace_web_test");
  const selectedAll = selectAllWorkspaceIds(workspaces);

  expect(selectedOnce).toEqual(["workspace_web_test"]);
  expect(selectedTwice).toEqual([]);
  expect(selectedAll).toEqual(["workspace_web_test", "workspace_web_second"]);
  expect(getSelectedWorkspaces(workspaces, selectedAll).map((workspaceItem) => workspaceItem.displayName)).toEqual([
    "Web Test Workspace",
    "Second Workspace"
  ]);
  expect(getSelectedWorkspaces(workspaces, [])).toEqual([]);
});

test("bulk delete confirmation dialog shows selected count names and warning", () => {
  const html = renderToStaticMarkup(
    <BulkDeleteConfirmationContent selectedWorkspaces={[workspaceSummary(), workspaceSummary("workspace_web_second", "Second Workspace")]} />
  );

  expect(html).toContain("Delete selected workspaces");
  expect(html).toContain("2 workspaces selected.");
  expect(html).toContain("Web Test Workspace");
  expect(html).toContain("Second Workspace");
  expect(html).toContain("workspace-scoped product data");
});

test("single delete confirmation dialog names the workspace without raw id copy", () => {
  const html = renderToStaticMarkup(<DeleteWorkspaceConfirmationContent workspace={workspaceSummary()} />);

  expect(html).toContain("Delete workspace");
  expect(html).toContain("Web Test Workspace");
  expect(html).toContain("workspace-scoped product data");
  expect(html).not.toContain("workspace_web_test");
});

test("import page renders Observatory source intake and result panels", () => {
  const html = renderToStaticMarkup(<ImportConversationPage workspaceId="workspace_web_test" />);

  expect(html).toContain("Import Conversation");
  expect(html).toContain("data-testid=\"import-source-intake\"");
  expect(html).toContain("data-testid=\"import-result-panel\"");
  expect(html).toContain("Feishu text");
  expect(html).toContain("Canonical JSONL");
  expect(html).toContain("Upload file");
  expect(html).toContain("Import source");
  expect(html).toContain("import-action-row");
  expect(html).toContain("Paste transcript text");
  expect(html).toContain('data-page-width-mode="workspace"');
  expect(html).toContain('data-testid="import-workspace-layout"');
  expect(html).toContain('data-container-query-min-width="1040"');
  expect(html).not.toContain("durable source for workspace workspace_web_test");
});

test("root-level import page blocks import without workspace id", () => {
  const html = renderToStaticMarkup(<ImportPage />);

  expect(html).toContain("Select a workspace first");
  expect(html).not.toContain("Import source");
  expect(html).not.toContain("Paste raw text");
});

test("workspace detail renders Workspace Home read model and scoped module links", () => {
  const html = renderToStaticMarkup(
    <WorkspaceControlPage initialState={{ status: "ready", summary: workspaceHomeSummary() }} workspaceId="workspace_web_test" />
  );

  expect(html).toContain("Workspace Home");
  expect(html).toContain("Bind source speakers");
  expect(html).toContain("Latest source import");
  expect(html).toContain("/workspaces/workspace_web_test/import");
  expect(html).toContain("/workspaces/workspace_web_test/roles");
  expect(html).toContain("/workspaces/workspace_web_test/profile/build");
  expect(html).toContain("/workspaces/workspace_web_test/profile/preview");
  expect(html).toContain("/workspaces/workspace_web_test/chat");
  expect(html).toContain("/workspaces/workspace_web_test/trace");
  expect(html).not.toContain("Records 1");
  expect(html).not.toContain("Attention 1");
  expect(html).not.toContain("No persisted activity yet");
});

test("import result panel renders successful import metadata and next actions", () => {
  const html = renderToStaticMarkup(<ImportResultPanel result={successResult()} />);

  expect(html).toContain("Import complete");
  expect(html).toContain("feishu_input.txt");
  expect(html).toContain("12 canonical messages");
  expect(html).toContain("2 speakers detected");
  expect(html).toContain("Parse status");
  expect(html).toContain("Go to Roles");
  expect(html).toContain("/workspaces/workspace_web_test/roles?sourceDocumentId=source_web_test");
  expect(html).not.toContain("workspaceId");
  expect(html).not.toContain(">sourceDocumentId<");
});

test("import result panel renders parser quality warnings", () => {
  const result = successResult();
  if (result.status !== "success") {
    throw new Error("Expected success import fixture.");
  }

  result.importResponse.importQuality.report.warnings = ["Timestamp timezone missing", "One speaker label was normalized"];
  const html = renderToStaticMarkup(<ImportResultPanel result={result} />);

  expect(html).toContain("Quality warnings");
  expect(html).toContain("Timestamp timezone missing");
  expect(html).toContain("One speaker label was normalized");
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

test("import page defaults to Feishu text without the canonical conversion guide", () => {
  const html = renderToStaticMarkup(<ImportConversationPage workspaceId="workspace_web_test" />);

  expect(html).not.toContain("canonical-conversion-guide");
  expect(html).not.toContain("Convert any file with your AI agent");
});

test("canonical conversion guide renders copy action, field reference, and example line", () => {
  const html = renderToStaticMarkup(<CanonicalConversionGuide />);

  expect(html).toContain('data-testid="canonical-conversion-guide"');
  expect(html).toContain("Convert any file with your AI agent");
  expect(html).toContain("Copy conversion prompt");
  expect(html).toContain("sourceSpeakerLabel");
  expect(html).toContain("messageType");
  expect(html).toContain("Example line");
  expect(html).toContain("Let&#x27;s review the launch plan.");
});

test("conversion prompt encodes the parser contract and anti-fence rules", () => {
  expect(CANONICAL_CONVERSION_PROMPT).toContain('"sourceSpeakerLabel" (REQUIRED)');
  expect(CANONICAL_CONVERSION_PROMPT).toContain('"text" (REQUIRED)');
  expect(CANONICAL_CONVERSION_PROMPT).toContain("No markdown code fences");
  expect(CANONICAL_CONVERSION_PROMPT).toContain("Do NOT wrap the lines in a JSON array");
  expect(CANONICAL_CONVERSION_PROMPT).toContain("ISO 8601");
  expect(CANONICAL_CONVERSION_PROMPT).toContain("attachment_marker");
});

test("import result panel offers fix-it prompt for canonical JSONL parse errors only", () => {
  const parseError: ImportSubmissionResult = {
    status: "error",
    errorCode: "SOURCE_IMPORT_PARSE_ERROR",
    message: "Line 3 is not valid JSON.",
    statusCode: 400
  };
  const canonicalHtml = renderToStaticMarkup(<ImportResultPanel result={parseError} sourceFormat="canonical_jsonl" />);
  const feishuHtml = renderToStaticMarkup(<ImportResultPanel result={parseError} sourceFormat="feishu_text" />);
  const unknownFormatHtml = renderToStaticMarkup(<ImportResultPanel result={parseError} />);

  expect(canonicalHtml).toContain('data-testid="canonical-fixit-prompt"');
  expect(canonicalHtml).toContain("Copy fix-it prompt");
  expect(canonicalHtml).toContain("Line 3 is not valid JSON.");
  expect(feishuHtml).not.toContain("canonical-fixit-prompt");
  expect(unknownFormatHtml).not.toContain("canonical-fixit-prompt");
});

test("fix-it prompt embeds importer errors, issues, and output rules", () => {
  const prompt = buildCanonicalFixItPrompt({
    message: "Duplicate sourceMessageId 'msg-002' on line 4.",
    issues: [{ path: "rawText", message: "Invalid timestamp '2026-13-40'." }]
  });

  expect(prompt).toContain("Duplicate sourceMessageId 'msg-002' on line 4.");
  expect(prompt).toContain("rawText: Invalid timestamp '2026-13-40'.");
  expect(prompt).toContain("Output ONLY the corrected JSONL lines");
  expect(prompt).toContain('"sourceSpeakerLabel" (REQUIRED)');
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
function workspace(id = "workspace_web_test", displayName = "Web Test Workspace"): Workspace {
  return {
    id,
    displayName,
    createdAt: "2026-06-30T08:00:00.000Z",
    updatedAt: "2026-06-30T08:15:00.000Z",
    lastActivityAt: "2026-06-30T08:30:00.000Z"
  };
}

// Builds a workspace summary fixture for catalog render tests.
function workspaceSummary(id = "workspace_web_test", displayName = "Web Test Workspace"): WorkspaceSummary {
  return {
    ...workspace(id, displayName),
    counts: {
      sourceDocumentCount: 1,
      workspaceRoleCount: 2,
      targetRoleCount: 1,
      profileBuildRunCount: 3,
      chatSessionCount: 4
    },
    activeProfile: {
      commitNumber: 2,
      targetRoleDisplayName: "Alex Rivera",
      activeHeadCount: 1
    }
  };
}

// Builds a workspace home summary fixture for Workspace Home render tests.
function workspaceHomeSummary(): WorkspaceHomeSummary {
  const baseWorkspace = workspace();

  return {
    workspace: baseWorkspace,
    counts: {
      sourceDocumentCount: 1,
      pendingSourceDocumentCount: 1,
      targetRoleCount: 1,
      contextRoleCount: 1,
      profileBuildRunCount: 1,
      activePersonaHeadCount: 0,
      chatSessionCount: 0,
      providerTraceCount: 1,
      chatTraceCount: 0,
      traceIssueCount: 0
    },
    modules: [
      { key: "import", status: "ready", primaryCount: 1, attentionCount: 1, updatedAt: baseWorkspace.lastActivityAt },
      { key: "roles", status: "ready", primaryCount: 2, attentionCount: 1, updatedAt: baseWorkspace.lastActivityAt },
      { key: "profileBuild", status: "ready", primaryCount: 1, attentionCount: 0, updatedAt: baseWorkspace.lastActivityAt },
      { key: "profilePreview", status: "waiting", primaryCount: 0, attentionCount: 0 },
      { key: "chat", status: "waiting", primaryCount: 0, attentionCount: 0 },
      { key: "trace", status: "ready", primaryCount: 1, attentionCount: 0, updatedAt: baseWorkspace.lastActivityAt }
    ],
    nextActions: [
      {
        key: "roles",
        code: "bind_source_speakers"
      }
    ],
    activity: [
      {
        key: "import",
        occurredAt: baseWorkspace.lastActivityAt,
        count: 1
      }
    ]
  };
}
