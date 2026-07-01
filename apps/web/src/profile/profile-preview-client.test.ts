// Profile Preview client tests for Product API request wiring and response parsing.
import { expect, test, vi } from "vitest";
import type { ProfilePreviewResponse } from "@persona-memory/contracts";
import { buildProfilePreviewPath, buildRestorePersonaHeadPath, loadProfilePreview, restoreProfilePreviewHead } from "./profile-preview-client";

test("builds profile preview path with optional selector query", () => {
  expect(buildProfilePreviewPath("workspace profile", { targetRoleId: "role_target", commitId: "commit_1" })).toBe(
    "/api/workspaces/workspace%20profile/profile-preview?targetRoleId=role_target&commitId=commit_1"
  );
  expect(buildProfilePreviewPath("workspace_profile")).toBe("/api/workspaces/workspace_profile/profile-preview");
});

test("loads profile preview dashboard response", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(profilePreviewResponse()));
  const result = await loadProfilePreview(
    "workspace_profile_test",
    { targetRoleId: "role_target", commitId: "active" },
    { apiBaseUrl: "http://api.test", fetcher }
  );

  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "http://api.test/api/workspaces/workspace_profile_test/profile-preview?targetRoleId=role_target&commitId=active"
  );
  expect(result).toMatchObject({
    status: "ready",
    preview: {
      selectedTargetRoleId: "role_target",
      activeCommit: { personaCommitId: "commit_active_1" }
    }
  });
});

test("restores active Persona head through the Product API", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse({
      head: {
        workspaceId: "workspace_profile_test",
        targetRoleId: "role_target",
        activeCommitId: "commit_1",
        updatedAt: "2026-06-30T10:00:00.000Z"
      },
      headMovementAudit: {
        id: "head_audit_1",
        workspaceId: "workspace_profile_test",
        targetRoleId: "role_target",
        fromCommitId: "commit_2",
        toCommitId: "commit_1",
        reason: "restore",
        requestedBy: "user",
        createdAt: "2026-06-30T10:00:01.000Z"
      }
    })
  );
  const result = await restoreProfilePreviewHead(
    "workspace_profile_test",
    {
      workspaceId: "workspace_profile_test",
      targetRoleId: "role_target",
      toCommitId: "commit_1",
      requestedBy: "user"
    },
    { apiBaseUrl: "http://api.test", fetcher }
  );
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(buildRestorePersonaHeadPath("workspace profile")).toBe("/api/workspaces/workspace%20profile/profile-preview/restore-head");
  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_profile_test/profile-preview/restore-head");
  expect(requestInit.method).toBe("POST");
  expect(JSON.parse(String(requestInit.body))).toEqual({
    workspaceId: "workspace_profile_test",
    targetRoleId: "role_target",
    toCommitId: "commit_1",
    requestedBy: "user"
  });
  expect(result).toMatchObject({
    head: { activeCommitId: "commit_1" },
    headMovementAudit: { reason: "restore", requestedBy: "user" }
  });
});

test("maps profile preview API errors", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        error: {
          code: "WORKSPACE_NOT_FOUND",
          message: "Workspace was not found.",
          requestId: "req-preview"
        }
      },
      404
    )
  );
  const result = await loadProfilePreview("workspace_missing", {}, { apiBaseUrl: "http://api.test", fetcher });

  expect(result).toMatchObject({
    status: "error",
    errorCode: "WORKSPACE_NOT_FOUND",
    message: "Workspace was not found.",
    statusCode: 404
  });
});

// Builds a successful Profile Preview response fixture.
function profilePreviewResponse(): ProfilePreviewResponse {
  return {
    workspaceId: "workspace_profile_test",
    targetRoles: [
      {
        id: "role_target",
        workspaceId: "workspace_profile_test",
        displayName: "Alice Target",
        note: "Owns profile",
        hasActivePersonaDocument: true,
        activeCommitId: "commit_active_1",
        activeCommitNumber: 1,
        activeCommitCreatedAt: "2026-06-30T09:30:00.000Z",
        createdAt: "2026-06-30T08:00:00.000Z",
        updatedAt: "2026-06-30T09:00:00.000Z"
      }
    ],
    selectedTargetRoleId: "role_target",
    activeCommit: {
      personaDocumentId: "persona_doc_active",
      personaCommitId: "commit_active_1",
      commitNumber: 1,
      createdAt: "2026-06-30T09:30:00.000Z",
      sourceManifestHash: "sha256:source",
      profileDocumentHash: "sha256:profile",
      lastProfileBuildRunId: "profile_build_run_preview",
      changedSections: ["role_profile"],
      sourceDocumentCount: 1
    },
    versionTimeline: [
      {
        personaCommitId: "commit_active_1",
        commitNumber: 1,
        createdAt: "2026-06-30T09:30:00.000Z",
        isActive: true,
        isSelected: true,
        changedSections: ["role_profile"],
        sourceDocumentCount: 1
      }
    ],
    personaDocument: {
      workspaceId: "workspace_profile_test",
      targetRoleId: "role_target",
      personaCommitId: "commit_active_1",
      roleProfile: {
        summary: "Practical.",
        identityFacts: [],
        valuesAndMotivations: [],
        preferencesAndBoundaries: []
      },
      dialogueStyleProfile: {
        summary: "Direct.",
        tonePatterns: [],
        expressionPatterns: [],
        repairAndBoundaryPatterns: []
      },
      decisionActionProfile: {
        summary: "Evidence-oriented.",
        goalPatterns: [],
        tradeoffPatterns: [],
        riskAndEvidencePatterns: []
      },
      relationshipMemories: [],
      topicMemories: []
    },
    roleDisplayNames: {
      role_target: "Alice Target"
    }
  };
}

// Creates a JSON fetch response for mocked client calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json"
    }
  });
}
