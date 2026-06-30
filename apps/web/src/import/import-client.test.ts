// Import client tests for payload construction and API state handling.
import { expect, test, vi } from "vitest";
import type { ConversationSourceImportResponse, CreateWorkspaceResponse } from "@persona-memory/contracts";
import { submitConversationImport, type ImportFormState } from "./import-client";

test("submits create-workspace and source-import payloads through current contracts", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(jsonResponse(createWorkspaceResponse()))
    .mockResolvedValueOnce(jsonResponse(conversationImportResponse()));
  const result = await submitConversationImport(
    {
      workspaceMode: "new",
      workspaceId: "",
      sourceFormat: "feishu_text",
      filename: "feishu_input.txt",
      rawText: "说话人 1 00:01\n你好"
    },
    {
      apiBaseUrl: "http://api.test",
      fetcher,
      now: () => new Date("2026-06-30T08:00:00.000Z")
    }
  );
  const createCall = fetcher.mock.calls[0];
  const importCall = fetcher.mock.calls[1];
  const createPayload = JSON.parse((createCall?.[1] as RequestInit).body as string) as { displayName: string };
  const importPayload = JSON.parse((importCall?.[1] as RequestInit).body as string) as Record<string, unknown>;

  expect(result.status).toBe("success");
  expect(createCall?.[0]).toBe("http://api.test/api/workspaces");
  expect(createPayload.displayName).toBe("Import feishu_input.txt 2026-06-30T08:00:00.000Z");
  expect(importCall?.[0]).toBe("http://api.test/api/workspaces/workspace_web_test/sources");
  expect(importPayload).toEqual({
    sourceKind: "uploaded_conversation",
    sourceFormat: "feishu_text",
    filename: "feishu_input.txt",
    rawText: "说话人 1 00:01\n你好"
  });
});

test("displays API_DEPENDENCY_MISSING as a dependency error state", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(jsonResponse(createWorkspaceResponse()))
    .mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            code: "API_DEPENDENCY_MISSING",
            message: "Source import service is not configured.",
            requestId: "req_web_test"
          }
        },
        503
      )
    );
  const result = await submitConversationImport(validFormState(), {
    apiBaseUrl: "http://api.test",
    fetcher
  });

  expect(result).toMatchObject({
    status: "error",
    errorCode: "API_DEPENDENCY_MISSING",
    message: "Source import service is not configured.",
    statusCode: 503
  });
});

test("returns client validation state before empty text import", async () => {
  const fetcher = vi.fn();
  const result = await submitConversationImport(
    {
      ...validFormState(),
      rawText: " "
    },
    { fetcher }
  );

  expect(result).toMatchObject({
    status: "error",
    errorCode: "CLIENT_VALIDATION_ERROR"
  });
  expect(fetcher).not.toHaveBeenCalled();
});

// Builds a valid import form fixture for client tests.
function validFormState(): ImportFormState {
  return {
    workspaceMode: "new",
    workspaceId: "",
    sourceFormat: "feishu_text",
    filename: "feishu_input.txt",
    rawText: "说话人 1 00:01\n你好"
  };
}

// Builds a typed workspace creation response fixture.
function createWorkspaceResponse(): CreateWorkspaceResponse {
  return {
    workspace: {
      id: "workspace_web_test",
      displayName: "Web Test Workspace",
      createdAt: "2026-06-30T08:00:00.000Z",
      updatedAt: "2026-06-30T08:00:00.000Z"
    }
  };
}

// Builds a typed source import response fixture.
function conversationImportResponse(): ConversationSourceImportResponse {
  return {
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
  };
}

// Creates a JSON fetch response for mocked network calls.
function jsonResponse(body: unknown, status = 201): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json"
    }
  });
}
