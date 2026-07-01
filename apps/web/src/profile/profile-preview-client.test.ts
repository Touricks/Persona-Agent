// Profile Preview client tests for Product API request wiring and response parsing.
import { expect, test, vi } from "vitest";
import type { ProfilePreviewResponse } from "@persona-memory/contracts";
import { buildProfilePreviewPath, loadProfilePreview } from "./profile-preview-client";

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
