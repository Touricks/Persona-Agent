// Import client tests for payload construction and API state handling.
import { expect, test, vi } from "vitest";
import type { ConversationSourceImportResponse } from "@persona-memory/contracts";
import { prepareCanonicalRawText, submitConversationImport, type ImportFormState } from "./import-client";

test("submits source import payloads through the scoped workspace contract", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(conversationImportResponse()));
  const result = await submitConversationImport(
    "workspace_web_test",
    {
      sourceFormat: "feishu_text",
      filename: "feishu_input.txt",
      rawText: "说话人 1 00:01\n你好"
    },
    {
      apiBaseUrl: "http://api.test",
      fetcher
    }
  );
  const importCall = fetcher.mock.calls[0];
  const importPayload = JSON.parse((importCall?.[1] as RequestInit).body as string) as Record<string, unknown>;

  expect(result.status).toBe("success");
  expect(importCall?.[0]).toBe("http://api.test/api/workspaces/workspace_web_test/sources");
  expect(importPayload).toEqual({
    sourceKind: "uploaded_conversation",
    sourceFormat: "feishu_text",
    filename: "feishu_input.txt",
    rawText: "说话人 1 00:01\n你好"
  });
});

test("displays API_DEPENDENCY_MISSING as a dependency error state", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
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
  const result = await submitConversationImport("workspace_web_test", validFormState(), {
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
    "workspace_web_test",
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

test("returns client validation state before importing without workspace id", async () => {
  const fetcher = vi.fn();
  const result = await submitConversationImport(" ", validFormState(), { fetcher });

  expect(result).toMatchObject({
    status: "error",
    errorCode: "CLIENT_VALIDATION_ERROR",
    message: "Select a workspace before importing a source."
  });
  expect(fetcher).not.toHaveBeenCalled();
});

test("strips markdown code fences from pasted canonical JSONL before submission", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(conversationImportResponse()));
  const jsonlLine = '{"sourceSpeakerLabel":"Speaker 1","text":"你好"}';
  const result = await submitConversationImport(
    "workspace_web_test",
    {
      sourceFormat: "canonical_jsonl",
      filename: "conversation.jsonl",
      rawText: "```jsonl\n" + jsonlLine + "\n```"
    },
    {
      apiBaseUrl: "http://api.test",
      fetcher
    }
  );
  const importPayload = JSON.parse((fetcher.mock.calls[0]?.[1] as RequestInit).body as string) as Record<string, unknown>;

  expect(result.status).toBe("success");
  expect(importPayload.rawText).toBe(jsonlLine);
  expect(importPayload.sourceFormat).toBe("canonical_jsonl");
});

test("rejects top-level JSON array pastes for canonical JSONL before hitting the API", async () => {
  const fetcher = vi.fn();
  const result = await submitConversationImport(
    "workspace_web_test",
    {
      sourceFormat: "canonical_jsonl",
      filename: "conversation.jsonl",
      rawText: '[{"sourceSpeakerLabel":"Speaker 1","text":"你好"}]'
    },
    { fetcher }
  );

  expect(result).toMatchObject({
    status: "error",
    errorCode: "CLIENT_VALIDATION_ERROR"
  });
  expect(result.status === "error" && result.message).toContain("one JSON object per line");
  expect(fetcher).not.toHaveBeenCalled();
});

test("prepareCanonicalRawText keeps plain JSONL untouched and strips fences", () => {
  const jsonl = '{"speaker":"A","text":"hi"}\n{"speaker":"B","text":"yo"}';

  expect(prepareCanonicalRawText(jsonl)).toEqual({ rawText: jsonl });
  expect(prepareCanonicalRawText("```json\n" + jsonl + "\n```")).toEqual({ rawText: jsonl });
  expect(prepareCanonicalRawText('[\n{"speaker":"A","text":"hi"}\n]')).toMatchObject({
    status: "error",
    errorCode: "CLIENT_VALIDATION_ERROR"
  });
});

test("feishu submissions are not touched by canonical pre-normalization", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(conversationImportResponse()));
  const fencedFeishuText = "```\n说话人 1 00:01\n你好\n```";
  await submitConversationImport(
    "workspace_web_test",
    {
      ...validFormState(),
      rawText: fencedFeishuText
    },
    { apiBaseUrl: "http://api.test", fetcher }
  );
  const importPayload = JSON.parse((fetcher.mock.calls[0]?.[1] as RequestInit).body as string) as Record<string, unknown>;

  expect(importPayload.rawText).toBe(fencedFeishuText);
});

// Builds a valid import form fixture for client tests.
function validFormState(): ImportFormState {
  return {
    sourceFormat: "feishu_text",
    filename: "feishu_input.txt",
    rawText: "说话人 1 00:01\n你好"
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
