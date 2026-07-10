// Workspace client tests for catalog API payloads and state helpers.
import { beforeEach, expect, test, vi } from "vitest";
import type {
  DeleteWorkspaceResponse,
  ListWorkspacesResponse,
  WorkspaceHomeSummaryResponse,
  WorkspaceResponse
} from "@persona-memory/contracts";
import {
  bulkDeleteWorkspaces,
  createWorkspace,
  deleteWorkspace,
  loadWorkspaceHomeSummary,
  loadWorkspaceCatalog,
  removeWorkspaceFromCatalog,
  renameWorkspace
} from "./workspace-client";
import {
  clearWorkspaceShellIdentityCache,
  readWorkspaceShellIdentity,
  writeWorkspaceShellIdentity
} from "./workspace-shell-cache";

beforeEach(() => {
  clearWorkspaceShellIdentityCache();
});

test("loads workspace catalog through GET /api/workspaces", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(listWorkspacesResponse()));
  const result = await loadWorkspaceCatalog({ apiBaseUrl: "http://api.test", fetcher });

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces");
  expect((fetcher.mock.calls[0]?.[1] as RequestInit).method).toBe("GET");
  expect(result).toMatchObject({
    status: "ready",
    workspaces: [{ id: "workspace_web_test", displayName: "Web Test Workspace" }]
  });
});

test("creates workspace through POST /api/workspaces with displayName", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(workspaceResponse(), 201));
  const result = await createWorkspace("Smoke Workspace", { apiBaseUrl: "http://api.test", fetcher });
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces");
  expect(requestInit.method).toBe("POST");
  expect(JSON.parse(requestInit.body as string)).toEqual({ displayName: "Smoke Workspace" });
  expect(result).toMatchObject({
    status: "ready",
    workspace: { displayName: "Web Test Workspace" }
  });
});

test("renames workspace through PATCH /api/workspaces/:workspaceId", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(workspaceResponse()));
  const result = await renameWorkspace("workspace_web_test", "Renamed Workspace", {
    apiBaseUrl: "http://api.test",
    fetcher
  });
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_web_test");
  expect(requestInit.method).toBe("PATCH");
  expect(JSON.parse(requestInit.body as string)).toEqual({ displayName: "Renamed Workspace" });
  expect(result.status).toBe("ready");
});

test("loads workspace home summary through GET /api/workspaces/:workspaceId/home-summary", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(workspaceHomeSummaryResponse()));
  const result = await loadWorkspaceHomeSummary("workspace_web_test", { apiBaseUrl: "http://api.test", fetcher });

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_web_test/home-summary");
  expect((fetcher.mock.calls[0]?.[1] as RequestInit).method).toBe("GET");
  expect(result).toMatchObject({
    status: "ready",
    summary: {
      workspace: { id: "workspace_web_test" },
      counts: { sourceDocumentCount: 1 },
      modules: expect.arrayContaining([expect.objectContaining({ key: "import", status: "ready" })])
    }
  });
});

test("deletes workspace through DELETE and removes it from catalog state", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(deleteWorkspaceResponse()));
  const result = await deleteWorkspace("workspace_web_test", { apiBaseUrl: "http://api.test", fetcher });
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;
  const remaining = removeWorkspaceFromCatalog(listWorkspacesResponse().workspaces, "workspace_web_test");

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_web_test");
  expect(requestInit.method).toBe("DELETE");
  expect(result).toMatchObject({ workspaceId: "workspace_web_test" });
  expect(remaining).toHaveLength(0);
});

test("bulk deletes workspaces through POST /api/workspaces/bulk-delete", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse({
      deletedWorkspaceIds: ["workspace_web_test", "workspace_web_second"],
      deletedAt: "2026-06-30T08:45:00.000Z"
    })
  );
  const result = await bulkDeleteWorkspaces(["workspace_web_test", "workspace_web_second"], {
    apiBaseUrl: "http://api.test",
    fetcher
  });
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/bulk-delete");
  expect(requestInit.method).toBe("POST");
  expect(JSON.parse(requestInit.body as string)).toEqual({
    workspaceIds: ["workspace_web_test", "workspace_web_second"]
  });
  expect(result).toMatchObject({
    deletedWorkspaceIds: ["workspace_web_test", "workspace_web_second"]
  });
});

test("bulk delete maps WORKSPACE_NOT_FOUND errors for UI refresh handling", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        error: {
          code: "WORKSPACE_NOT_FOUND",
          message: "Workspace not found: workspace_missing",
          requestId: "req-test"
        }
      },
      404
    )
  );
  const result = await bulkDeleteWorkspaces(["workspace_web_test", "workspace_missing"], {
    apiBaseUrl: "http://api.test",
    fetcher
  });

  expect(result).toMatchObject({
    status: "error",
    errorCode: "WORKSPACE_NOT_FOUND",
    message: "Workspace not found: workspace_missing"
  });
});

test("rename updates the cached shell display name while preserving the cached active profile", async () => {
  writeWorkspaceShellIdentity("workspace_web_test", {
    displayName: "Web Test Workspace",
    activeProfile: { commitNumber: 5, targetRoleDisplayName: "Alice", activeHeadCount: 1 }
  });
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(renamedWorkspaceResponse()));

  await renameWorkspace("workspace_web_test", "Renamed Workspace", { apiBaseUrl: "http://api.test", fetcher });

  expect(readWorkspaceShellIdentity("workspace_web_test")).toEqual({
    displayName: "Renamed Workspace",
    activeProfile: { commitNumber: 5, targetRoleDisplayName: "Alice", activeHeadCount: 1 }
  });
});

test("delete removes the cached shell identity entry", async () => {
  writeWorkspaceShellIdentity("workspace_web_test", { displayName: "Web Test Workspace" });
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(deleteWorkspaceResponse()));

  await deleteWorkspace("workspace_web_test", { apiBaseUrl: "http://api.test", fetcher });

  expect(readWorkspaceShellIdentity("workspace_web_test")).toBeUndefined();
});

test("bulk delete removes every deleted workspace's cached shell identity entry", async () => {
  writeWorkspaceShellIdentity("workspace_web_test", { displayName: "Web Test Workspace" });
  writeWorkspaceShellIdentity("workspace_web_second", { displayName: "Second Workspace" });
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse({
      deletedWorkspaceIds: ["workspace_web_test", "workspace_web_second"],
      deletedAt: "2026-06-30T08:45:00.000Z"
    })
  );

  await bulkDeleteWorkspaces(["workspace_web_test", "workspace_web_second"], { apiBaseUrl: "http://api.test", fetcher });

  expect(readWorkspaceShellIdentity("workspace_web_test")).toBeUndefined();
  expect(readWorkspaceShellIdentity("workspace_web_second")).toBeUndefined();
});

// Builds a typed list response fixture.
function listWorkspacesResponse(): ListWorkspacesResponse {
  return {
    workspaces: [
      {
        id: "workspace_web_test",
        displayName: "Web Test Workspace",
        createdAt: "2026-06-30T08:00:00.000Z",
        updatedAt: "2026-06-30T08:15:00.000Z",
        lastActivityAt: "2026-06-30T08:30:00.000Z",
        counts: {
          sourceDocumentCount: 1,
          workspaceRoleCount: 2,
          targetRoleCount: 1,
          profileBuildRunCount: 3,
          chatSessionCount: 4
        }
      }
    ]
  };
}

// Builds a typed workspace response fixture.
function workspaceResponse(): WorkspaceResponse {
  return {
    workspace: {
      id: "workspace_web_test",
      displayName: "Web Test Workspace",
      createdAt: "2026-06-30T08:00:00.000Z",
      updatedAt: "2026-06-30T08:15:00.000Z",
      lastActivityAt: "2026-06-30T08:30:00.000Z"
    }
  };
}

// Builds a typed workspace response fixture reflecting a rename to "Renamed Workspace".
function renamedWorkspaceResponse(): WorkspaceResponse {
  const response = workspaceResponse();

  return { workspace: { ...response.workspace, displayName: "Renamed Workspace" } };
}

// Builds a typed workspace home response fixture.
function workspaceHomeSummaryResponse(): WorkspaceHomeSummaryResponse {
  const workspace = workspaceResponse().workspace;

  return {
    summary: {
      workspace,
      counts: {
        sourceDocumentCount: 1,
        pendingSourceDocumentCount: 1,
        targetRoleCount: 1,
        contextRoleCount: 0,
        profileBuildRunCount: 0,
        activePersonaHeadCount: 0,
        chatSessionCount: 0,
        providerTraceCount: 0,
        chatTraceCount: 0,
        traceIssueCount: 0
      },
      modules: [
        { key: "import", status: "ready", primaryCount: 1, attentionCount: 1, updatedAt: workspace.lastActivityAt },
        { key: "roles", status: "ready", primaryCount: 1, attentionCount: 1, updatedAt: workspace.lastActivityAt },
        { key: "profileBuild", status: "waiting", primaryCount: 0, attentionCount: 0 },
        { key: "profilePreview", status: "waiting", primaryCount: 0, attentionCount: 0 },
        { key: "chat", status: "waiting", primaryCount: 0, attentionCount: 0 },
        { key: "trace", status: "waiting", primaryCount: 0, attentionCount: 0 }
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
          occurredAt: workspace.lastActivityAt,
          count: 1
        }
      ]
    }
  };
}

// Builds a typed delete response fixture.
function deleteWorkspaceResponse(): DeleteWorkspaceResponse {
  return {
    workspaceId: "workspace_web_test",
    deletedAt: "2026-06-30T08:45:00.000Z"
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
