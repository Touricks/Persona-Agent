// Persona Chat transcript import Next proxy tests for Product API route forwarding.
import { afterEach, expect, test, vi } from "vitest";
import { POST as importChatTranscript } from "../../app/api/workspaces/[workspaceId]/chat-transcript-imports/route";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("Persona Chat transcript import proxy forwards POST to Fastify", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ sourceDocument: { id: "source_chat_import_1" } }, 201));
  vi.stubGlobal("fetch", fetcher);

  const response = await importChatTranscript(
    new Request("http://web.test/api/workspaces/workspace_chat_test/chat-transcript-imports", {
      method: "POST",
      body: JSON.stringify({
        sessionId: "chat_session_1",
        allowedUpdateOwnerRoleId: "role_owner",
        policyVersion: "persona-memory-v10-p0",
        promptVersion: "prompt.agent-chat-import.v1"
      }),
      headers: {
        "content-type": "application/json"
      }
    }),
    {
      params: Promise.resolve({ workspaceId: "workspace_chat_test" })
    }
  );
  const body = await response.json();

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8787/api/workspaces/workspace_chat_test/chat-transcript-imports");
  expect((fetcher.mock.calls[0]?.[1] as RequestInit).method).toBe("POST");
  expect(response.status).toBe(201);
  expect(body.sourceDocument.id).toBe("source_chat_import_1");
});

// Creates a JSON fetch response for mocked proxy calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json"
    }
  });
}
