// Role binding client tests for Product API request wiring and response parsing.
import { expect, test, vi } from "vitest";
import type {
  SourceBindingSummaryListResponse,
  SourceSpeakerListResponse,
  WorkspaceRoleListResponse
} from "@persona-memory/contracts";
import { confirmSpeakerBinding, loadRoleBindingView, selectSourceDocumentId } from "./role-binding-client";

test("loads source summaries roles and active source speakers", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(jsonResponse(sourceSummaryResponse()))
    .mockResolvedValueOnce(jsonResponse(roleListResponse()))
    .mockResolvedValueOnce(jsonResponse(sourceSpeakerListResponse()));
  const result = await loadRoleBindingView("workspace_web_test", "source_web_test", { apiBaseUrl: "http://api.test", fetcher });

  expect(fetcher.mock.calls.map((call) => call[0])).toEqual([
    "http://api.test/api/workspaces/workspace_web_test/sources",
    "http://api.test/api/workspaces/workspace_web_test/roles",
    "http://api.test/api/workspaces/workspace_web_test/sources/source_web_test/speakers"
  ]);
  expect(result).toMatchObject({
    status: "ready",
    selectedSourceDocumentId: "source_web_test",
    sourceSpeakers: [{ sourceSpeakerLabel: "Alice" }],
    bindings: [{ action: "bind_existing_target" }]
  });
});

test("falls back to latest source when requested source is absent", () => {
  const selectedSourceDocumentId = selectSourceDocumentId(sourceSummaryResponse().sources, "source_missing");

  expect(selectedSourceDocumentId).toBe("source_web_test");
});

test("confirms source speaker binding through POST", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        bindings: [
          {
            id: "binding_web_test",
            workspaceId: "workspace_web_test",
            sourceDocumentId: "source_web_test",
            sourceSpeakerId: "speaker_alice",
            workspaceRoleId: "role_alice",
            action: "bind_existing_target",
            status: "confirmed",
            confirmedByUser: true,
            updatedAt: "2026-06-30T08:10:00.000Z"
          }
        ],
        workspaceRoles: []
      },
      201
    )
  );
  const result = await confirmSpeakerBinding(
    "workspace_web_test",
    "source_web_test",
    { decisions: [{ sourceSpeakerId: "speaker_alice", decision: "bind_existing_target", roleId: "role_alice" }] },
    { apiBaseUrl: "http://api.test", fetcher }
  );
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_web_test/sources/source_web_test/speaker-bindings");
  expect(requestInit.method).toBe("POST");
  expect(JSON.parse(requestInit.body as string)).toEqual({
    decisions: [{ sourceSpeakerId: "speaker_alice", decision: "bind_existing_target", roleId: "role_alice" }]
  });
  expect(result).toMatchObject({ bindings: [{ action: "bind_existing_target", workspaceRoleId: "role_alice" }] });
});

test("maps RoleBindingService dependency errors", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        error: {
          code: "API_DEPENDENCY_MISSING",
          message: "Role binding service is not configured.",
          requestId: "req-test"
        }
      },
      503
    )
  );
  const result = await loadRoleBindingView("workspace_web_test", undefined, { apiBaseUrl: "http://api.test", fetcher });

  expect(result).toMatchObject({
    status: "error",
    errorCode: "API_DEPENDENCY_MISSING",
    message: "Role binding service is not configured."
  });
});

// Builds source binding summary fixtures for role registry tests.
function sourceSummaryResponse(): SourceBindingSummaryListResponse {
  return {
    sources: [
      {
        sourceDocumentId: "source_web_test",
        filename: "feishu_input.txt",
        parseStatus: "parsed",
        lifecycleStatus: "staged",
        bindingStatus: "pending",
        canDelete: false,
        speakerCount: 2,
        confirmedBindingCount: 1,
        canonicalMessageCount: 12,
        createdAt: "2026-06-30T08:00:00.000Z"
      }
    ]
  };
}

// Builds role list fixtures for role registry tests.
function roleListResponse(): WorkspaceRoleListResponse {
  return {
    roles: [
      {
        id: "role_alice",
        workspaceId: "workspace_web_test",
        displayName: "Alice",
        note: "Alice note",
        aliases: ["Alice"],
        profileClass: "target",
        createdAt: "2026-06-30T08:00:00.000Z",
        updatedAt: "2026-06-30T08:00:00.000Z"
      }
    ]
  };
}

// Builds source speaker list fixtures for role registry tests.
function sourceSpeakerListResponse(): SourceSpeakerListResponse {
  return {
    sourceSpeakers: [
      {
        id: "speaker_alice",
        workspaceId: "workspace_web_test",
        sourceDocumentId: "source_web_test",
        sourceSpeakerLabel: "Alice",
        sampleText: "hello",
        messageCount: 7,
        createdAt: "2026-06-30T08:00:00.000Z"
      }
    ],
    bindings: [
      {
        id: "binding_web_test",
        workspaceId: "workspace_web_test",
        sourceDocumentId: "source_web_test",
        sourceSpeakerId: "speaker_alice",
        workspaceRoleId: "role_alice",
        action: "bind_existing_target",
        status: "confirmed",
        confirmedByUser: true,
        updatedAt: "2026-06-30T08:10:00.000Z"
      }
    ]
  };
}

// Creates a JSON fetch response for mocked network calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json"
    }
  });
}
