// Import page render tests for the PersonaMemory workbench.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import WorkspacePage from "../../app/page";
import TracePage from "../../app/trace/page";
import { ImportConversationPage, ImportResultPanel } from "./ImportConversationPage";
import type { ImportSubmissionResult } from "./import-client";

test("home page renders a visible Import entry", () => {
  const html = renderToStaticMarkup(<WorkspacePage />);

  expect(html).toContain("Import");
  expect(html).toContain("/import");
});

test("home page renders a create workspace action before import", () => {
  const html = renderToStaticMarkup(<WorkspacePage />);

  expect(html).toContain("Create workspace");
});

test("import page renders file upload and raw text form controls", () => {
  const html = renderToStaticMarkup(<ImportConversationPage />);

  expect(html).toContain("Import Conversation");
  expect(html).toContain("Upload file");
  expect(html).toContain("Paste raw text");
  expect(html).toContain("Source format");
});

test("import result panel renders successful import metadata and next actions", () => {
  const html = renderToStaticMarkup(<ImportResultPanel result={successResult()} />);

  expect(html).toContain("Import complete");
  expect(html).toContain("source_web_test");
  expect(html).toContain("feishu_input.txt");
  expect(html).toContain("12 canonical messages");
  expect(html).toContain("Next action");
  expect(html).toContain("Review import in Trace");
  expect(html).toContain("Speaker Binding");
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
