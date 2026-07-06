// Role binding client tests for Product API request wiring and response parsing.
import { expect, test, vi } from "vitest";
import type {
  SourceBindingSummaryListResponse,
  SourceSpeakerListResponse,
  WorkspaceRoleListResponse
} from "@persona-memory/contracts";
import {
  confirmSpeakerBinding,
  createWorkspaceRole,
  deletePendingSource,
  loadRoleBindingView,
  saveSpeakerBindingDraft,
  selectSourceDocumentId,
  updateWorkspaceRole
} from "./role-binding-client";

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
    bindings: [{ action: "bind_existing_target" }],
    bindingDrafts: [{ decision: "create_new_target", displayName: "Draft Person" }]
  });
});

test("saves one speaker binding draft through PUT", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse({
      bindingDraft: {
        id: "draft_web_test",
        workspaceId: "workspace_web_test",
        sourceDocumentId: "source_web_test",
        sourceSpeakerId: "speaker_alice",
        decision: "create_new_target",
        displayName: "Draft Person",
        note: "",
        updatedAt: "2026-06-30T08:20:00.000Z"
      }
    })
  );
  const result = await saveSpeakerBindingDraft(
    "workspace_web_test",
    "source_web_test",
    "speaker_alice",
    { decision: "create_new_target", displayName: "Draft Person" },
    { apiBaseUrl: "http://api.test", fetcher }
  );
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "http://api.test/api/workspaces/workspace_web_test/sources/source_web_test/speakers/speaker_alice/binding-draft"
  );
  expect(requestInit.method).toBe("PUT");
  expect(JSON.parse(requestInit.body as string)).toEqual({ decision: "create_new_target", displayName: "Draft Person" });
  expect(result).toMatchObject({ bindingDraft: { decision: "create_new_target", displayName: "Draft Person" } });
});

test("maps duplicate draft names to the typed error envelope", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        error: {
          code: "DRAFT_DISPLAY_NAME_TAKEN",
          message: "Display name 'Draft Person' is already registered in this workspace.",
          requestId: "req-test"
        }
      },
      400
    )
  );
  const result = await saveSpeakerBindingDraft(
    "workspace_web_test",
    "source_web_test",
    "speaker_bob",
    { decision: "create_new_target", displayName: "Draft Person" },
    { apiBaseUrl: "http://api.test", fetcher }
  );

  expect(result).toMatchObject({ status: "error", errorCode: "DRAFT_DISPLAY_NAME_TAKEN", statusCode: 400 });
});

test("falls back to latest pending source when requested source is absent", () => {
  const selectedSourceDocumentId = selectSourceDocumentId(sourceSummaryResponse().sources, "source_missing");

  expect(selectedSourceDocumentId).toBe("source_web_test");
});

test("commits saved drafts through one empty-body POST", async () => {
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
          },
          {
            id: "binding_web_context",
            workspaceId: "workspace_web_test",
            sourceDocumentId: "source_web_test",
            sourceSpeakerId: "speaker_bob",
            workspaceRoleId: "role_bob",
            action: "create_new_context",
            status: "confirmed",
            confirmedByUser: true,
            updatedAt: "2026-06-30T08:10:00.000Z"
          },
          {
            id: "binding_web_other",
            workspaceId: "workspace_web_test",
            sourceDocumentId: "source_web_test",
            sourceSpeakerId: "speaker_other",
            action: "other",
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
  const result = await confirmSpeakerBinding("workspace_web_test", "source_web_test", { apiBaseUrl: "http://api.test", fetcher });
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_web_test/sources/source_web_test/speaker-bindings");
  expect(requestInit.method).toBe("POST");
  expect(JSON.parse(requestInit.body as string)).toEqual({});
  expect(result).toMatchObject({
    bindings: [
      { action: "bind_existing_target", workspaceRoleId: "role_alice" },
      { action: "create_new_context", workspaceRoleId: "role_bob" },
      { action: "other" }
    ]
  });
});

test("creates a user_self person through POST /roles", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        role: {
          ...roleListResponse().roles[0],
          id: "role_self",
          displayName: "Me",
          identityKind: "user_self"
        }
      },
      201
    )
  );
  const result = await createWorkspaceRole(
    "workspace_web_test",
    { displayName: "Me", profileClass: "target", identityKind: "user_self" },
    { apiBaseUrl: "http://api.test", fetcher }
  );
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_web_test/roles");
  expect(requestInit.method).toBe("POST");
  expect(JSON.parse(requestInit.body as string)).toEqual({ displayName: "Me", profileClass: "target", identityKind: "user_self" });
  expect(result).toMatchObject({ role: { displayName: "Me", identityKind: "user_self" } });
});

test("maps a duplicate user_self create to the typed 409 error envelope", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        error: {
          code: "USER_SELF_ROLE_ALREADY_EXISTS",
          message: "This workspace already has a self persona (user_self).",
          requestId: "req-test"
        }
      },
      409
    )
  );
  const result = await createWorkspaceRole(
    "workspace_web_test",
    { displayName: "Me Again", profileClass: "target", identityKind: "user_self" },
    { apiBaseUrl: "http://api.test", fetcher }
  );

  expect(result).toMatchObject({ status: "error", errorCode: "USER_SELF_ROLE_ALREADY_EXISTS", statusCode: 409 });
});

test("updates workspace role display fields through PATCH", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse({
      role: {
        ...roleListResponse().roles[0],
        displayName: "Renamed Alice",
        note: "Updated note"
      }
    })
  );
  const result = await updateWorkspaceRole(
    "workspace_web_test",
    "role_alice",
    { displayName: "Renamed Alice", note: "Updated note" },
    { apiBaseUrl: "http://api.test", fetcher }
  );
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_web_test/roles/role_alice");
  expect(requestInit.method).toBe("PATCH");
  expect(JSON.parse(requestInit.body as string)).toEqual({ displayName: "Renamed Alice", note: "Updated note" });
  expect(result).toMatchObject({ role: { displayName: "Renamed Alice", note: "Updated note" } });
});

test("deletes pending source through DELETE", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse({
      sourceDocumentId: "source_web_test",
      deletedAt: "2026-06-30T08:45:00.000Z"
    })
  );
  const result = await deletePendingSource("workspace_web_test", "source_web_test", {
    apiBaseUrl: "http://api.test",
    fetcher
  });
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_web_test/sources/source_web_test");
  expect(requestInit.method).toBe("DELETE");
  expect(requestInit.body).toBeUndefined();
  expect(result).toMatchObject({ sourceDocumentId: "source_web_test" });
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
        sourceDocumentId: "source_processed",
        filename: "processed_input.txt",
        parseStatus: "parsed",
        lifecycleStatus: "staged",
        bindingStatus: "processed",
        canDelete: false,
        speakerCount: 2,
        confirmedBindingCount: 2,
        canonicalMessageCount: 20,
        createdAt: "2026-06-30T08:30:00.000Z"
      },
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
    ],
    bindingDrafts: [
      {
        id: "draft_web_test",
        workspaceId: "workspace_web_test",
        sourceDocumentId: "source_web_test",
        sourceSpeakerId: "speaker_alice",
        decision: "create_new_target",
        displayName: "Draft Person",
        note: "",
        updatedAt: "2026-06-30T08:20:00.000Z"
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
