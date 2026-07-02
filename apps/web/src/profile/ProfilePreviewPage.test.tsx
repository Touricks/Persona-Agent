// Profile Preview render tests for active PersonaDocument dashboard states.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type { ProfilePreviewResponse } from "@persona-memory/contracts";
import { ProfilePreviewContent, RestorePersonaVersionDialog } from "./ProfilePreviewPage";

test("profile preview content renders target selector and no-target empty state", () => {
  const html = renderProfilePreviewContent({
    workspaceId: "workspace_profile_test",
    targetRoles: [],
    emptyStateReason: "no_target_roles",
    roleDisplayNames: {}
  });

  expect(html).toContain("No target roles");
  expect(html).toContain("No target roles are available for this workspace.");
  expect(html).toContain("/workspaces/workspace_profile_test/profile/build");
  expect(html).toContain("/workspaces/workspace_profile_test/roles");
});

test("profile preview content renders no-document empty state with build CTA", () => {
  const html = renderProfilePreviewContent({
    workspaceId: "workspace_profile_test",
    targetRoles: [targetRole({ hasActivePersonaDocument: false })],
    selectedTargetRoleId: "role_target",
    emptyStateReason: "target_has_no_active_persona_document",
    roleDisplayNames: { role_target: "Alice Target" }
  });

  expect(html).toContain("Target role");
  expect(html).toContain("Alice Target");
  expect(html).toContain("No active Persona profile");
  expect(html).toContain("Open Profile Build");
  expect(html).toContain("/workspaces/workspace_profile_test/profile/build");
});

test("profile preview content renders active five-domain dashboard without raw source text", () => {
  const html = renderProfilePreviewContent(activePreviewResponse());

  expect(html).toContain("Target role");
  expect(html).toContain("Alice Target");
  expect(html).toContain("Active version");
  expect(html).toContain("Version #2");
  expect(html).toContain("Created 2026-06-30 09:30 UTC");
  expect(html).toContain("Version timeline");
  expect(html).toContain("Historical version");
  expect(html).toContain("Restore version");
  expect(html).toContain("Role Profile");
  expect(html).toContain("Dialogue Style");
  expect(html).toContain("Decision / Action");
  expect(html).toContain("Relationship Memory");
  expect(html).toContain("Topic Memory");
  expect(html).toContain("Alice Target -&gt; Bob Context");
  expect(html).toContain("Practical and concise.");
  expect(countOccurrences(html, "Alice owns the target profile.")).toBe(1);
  expect(html).toContain("Prefers concise planning notes.");
  expect(html).not.toContain("Tracks weekly implementation risk.");
  expect(html).toContain("View all 12");
  expect(html).toContain("Direct dialogue.");
  expect(html).toContain("Evidence-oriented decisions.");
  expect(html).toContain("Cares about concrete plans.");
  expect(html).not.toContain("commit_active_2");
  expect(html).not.toContain("profile_build_run_preview");
  expect(html).not.toContain("RAW_SOURCE_QUOTE");
  expect(html).not.toContain("sourceSummary");
  expect(html).not.toContain("examples");
});

test("profile preview restore dialog explains safe head movement semantics", () => {
  const html = renderToStaticMarkup(
    <RestorePersonaVersionDialog
      commitNumber={1}
      disablePortalForServerRender
      isRestoring={false}
      onClose={vi.fn()}
      onConfirm={vi.fn()}
      open
    />
  );

  expect(html).toContain("Restore version #1?");
  expect(html).toContain(
    "Restore selects this historical Persona version as the active version. Existing version records are kept. Restore does not recover discarded source files or create a new memory version."
  );
});

test("profile preview content renders API error state", () => {
  const html = renderToStaticMarkup(
    <ProfilePreviewContent
      onCommitSelect={vi.fn()}
      onRestoreCommit={vi.fn(async () => true)}
      onTargetRoleChange={vi.fn()}
      restoreState={{ status: "idle" }}
      state={{
        status: "error",
        errorCode: "API_DEPENDENCY_MISSING",
        message: "Profile Preview service is not configured.",
        statusCode: 503
      }}
      workspaceId="workspace_profile_test"
    />
  );

  expect(html).toContain("API_DEPENDENCY_MISSING");
  expect(html).toContain("Profile Preview service is not configured.");
});

// Renders ready Profile Preview content with default callbacks.
function renderProfilePreviewContent(preview: ProfilePreviewResponse): string {
  return renderToStaticMarkup(
    <ProfilePreviewContent
      expandListsForServerRender
      onCommitSelect={vi.fn()}
      onRestoreCommit={vi.fn(async () => true)}
      onTargetRoleChange={vi.fn()}
      restoreState={{ status: "idle" }}
      state={{ status: "ready", preview }}
      workspaceId={preview.workspaceId}
    />
  );
}

// Builds an active Profile Preview response fixture.
function activePreviewResponse(): ProfilePreviewResponse {
  return {
    workspaceId: "workspace_profile_test",
    targetRoles: [targetRole({ hasActivePersonaDocument: true })],
    selectedTargetRoleId: "role_target",
    activeCommit: {
      personaDocumentId: "persona_doc_active",
      personaCommitId: "commit_active_2",
      commitNumber: 2,
      createdAt: "2026-06-30T09:30:00.000Z",
      sourceManifestHash: "sha256:source",
      profileDocumentHash: "sha256:profile",
      lastProfileBuildRunId: "profile_build_run_preview",
      changedSections: ["role_profile", "relationship_memory"],
      sourceDocumentCount: 1
    },
    versionTimeline: [
      {
        personaCommitId: "commit_active_2",
        commitNumber: 2,
        createdAt: "2026-06-30T09:30:00.000Z",
        isActive: true,
        isSelected: true,
        changedSections: ["role_profile", "relationship_memory"],
        sourceDocumentCount: 1
      },
      {
        personaCommitId: "commit_active_1",
        commitNumber: 1,
        createdAt: "2026-06-29T09:30:00.000Z",
        isActive: false,
        isSelected: false,
        changedSections: ["role_profile"],
        sourceDocumentCount: 1
      }
    ],
    personaDocument: {
      workspaceId: "workspace_profile_test",
      targetRoleId: "role_target",
      personaCommitId: "commit_active_2",
      roleProfile: {
        summary: "Practical and concise.",
        identityFacts: [
          { factId: "fact_identity", statement: "Alice owns the target profile.", sourceSummary: "RAW_SOURCE_QUOTE" },
          { factId: "fact_identity_duplicate", statement: "Alice owns the target profile!" },
          { factId: "fact_identity_1", statement: "Prefers concise planning notes." },
          { factId: "fact_identity_2", statement: "Uses checklists for release work." },
          { factId: "fact_identity_3", statement: "Separates design review from coding." },
          { factId: "fact_identity_4", statement: "Documents blockers before handoff." },
          { factId: "fact_identity_5", statement: "Values product evidence in demos." },
          { factId: "fact_identity_6", statement: "Avoids unsupported technical claims." },
          { factId: "fact_identity_7", statement: "Keeps preview pages read only." },
          { factId: "fact_identity_8", statement: "Checks role ownership explicitly." },
          { factId: "fact_identity_9", statement: "Reviews trace evidence after builds." },
          { factId: "fact_identity_10", statement: "Tracks weekly implementation risk." },
          { factId: "fact_identity_11", statement: "Maintains restore semantics carefully." }
        ],
        valuesAndMotivations: [{ patternId: "pattern_value", summary: "Optimizes for clarity.", examples: ["RAW_SOURCE_QUOTE"] }],
        preferencesAndBoundaries: [{ patternId: "pattern_boundary", summary: "Avoids unsupported claims.", limits: ["Use evidence."] }]
      },
      dialogueStyleProfile: {
        summary: "Direct dialogue.",
        tonePatterns: [{ patternId: "pattern_tone", summary: "Uses crisp wording.", examples: ["RAW_SOURCE_QUOTE"] }],
        expressionPatterns: [{ patternId: "pattern_expression", summary: "Prefers concrete nouns." }],
        repairAndBoundaryPatterns: [{ patternId: "pattern_repair", summary: "Clarifies uncertainty." }]
      },
      decisionActionProfile: {
        summary: "Evidence-oriented decisions.",
        goalPatterns: [{ patternId: "pattern_goal", summary: "Moves work forward." }],
        tradeoffPatterns: [{ patternId: "pattern_tradeoff", summary: "Balances speed and rigor." }],
        riskAndEvidencePatterns: [{ patternId: "pattern_risk", summary: "Surfaces missing evidence." }]
      },
      relationshipMemories: [
        {
          counterpartRoleId: "role_context",
          summary: "Works with Bob Context.",
          knownFactsAboutCounterpart: [{ factId: "fact_counterpart", statement: "Bob contributes context." }],
          interactionPatterns: [{ patternId: "pattern_interaction", summary: "Alice Target asks Bob Context for constraints." }],
          relationshipBoundaries: [{ patternId: "pattern_relationship_boundary", summary: "Keep decisions with Alice Target." }]
        }
      ],
      topicMemories: [
        {
          topicKey: "planning",
          normalizedTopic: "Planning",
          summary: "Cares about concrete plans.",
          stanceOrPreference: [{ patternId: "pattern_topic_stance", summary: "Prefers ordered next steps." }],
          ongoingThreads: [{ patternId: "pattern_topic_thread", summary: "Tracks implementation phases." }]
        }
      ]
    },
    roleDisplayNames: {
      role_target: "Alice Target",
      role_context: "Bob Context"
    }
  };
}

// Builds a target role fixture for Profile Preview tests.
function targetRole({ hasActivePersonaDocument }: { hasActivePersonaDocument: boolean }): ProfilePreviewResponse["targetRoles"][number] {
  return {
    id: "role_target",
    workspaceId: "workspace_profile_test",
    displayName: "Alice Target",
    note: "Owns the profile",
    hasActivePersonaDocument,
    ...(hasActivePersonaDocument
      ? {
          activeCommitId: "commit_active_2",
          activeCommitNumber: 2,
          activeCommitCreatedAt: "2026-06-30T09:30:00.000Z"
        }
      : {}),
    createdAt: "2026-06-30T08:00:00.000Z",
    updatedAt: "2026-06-30T09:00:00.000Z"
  };
}

// Counts non-overlapping occurrences in rendered markup.
function countOccurrences(value: string, needle: string): number {
  return value.split(needle).length - 1;
}
