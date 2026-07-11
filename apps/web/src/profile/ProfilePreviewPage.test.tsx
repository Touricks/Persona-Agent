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
  expect(html).toContain('data-testid="preview-commit-summary-title"');
  expect(html).toContain("Created 2026-06-30 09:30 UTC");
  expect(html).toContain("Version timeline");
  expect(html).toContain("Historical version");
  expect(html).toContain("Restore version");
  expect(html).toContain('data-testid="profile-preview-workspace-layout"');
  expect(html).toContain('data-container-query-min-width="1040"');
  expect(html).toContain("Role &amp; Identity");
  expect(html).toContain("Dialogue Style");
  expect(html).toContain("Decision / Action");
  expect(html).toContain("Relationships");
  expect(html).toContain("Topics");
  expect(html).toContain("Alice Target -&gt; Bob Context");
  // Relationship memory renders file-style: currentSummary header plus append-only entries newest-first
  // (Segment #2 before Segment #1) with per-entry source-document provenance chips. Decision and topic
  // domains now emit Segment chips too, so the order check is scoped to the relationship scroll pane.
  expect(html).toContain("Works with Bob Context.");
  const relationshipSection = html.slice(html.indexOf("profile-relationship-list-scroll"), html.indexOf("profile-topic-list-scroll"));
  expect(relationshipSection).toContain("Segment #2");
  expect(relationshipSection).toContain("Segment #1");
  expect(relationshipSection.indexOf("Segment #2")).toBeLessThan(relationshipSection.indexOf("Segment #1"));
  expect(html).toContain("src_recent");
  expect(html).toContain("Bob contributes context.");
  // perceivedCounterpartView renders each statement under the "As seen by the counterpart" heading; the
  // verbatim evidence quote is never rendered (the RAW_SOURCE_QUOTE redaction assertion below also covers it).
  expect(html).toContain("As seen by the counterpart");
  expect(html).toContain("Bob sees Alice as the decision owner.");
  expect(html).toContain("Practical and concise.");
  expect(countOccurrences(html, "Alice owns the target profile.")).toBe(1);
  expect(html).toContain("Prefers concise planning notes.");
  expect(html).not.toContain("Tracks weekly implementation risk.");
  expect(html).toContain("View all 12");
  expect(html).toContain("Direct dialogue.");
  // Decision domain renders a flat append-only record list newest-first (Segment #2 before Segment #1),
  // scoped to the decision scroll pane, with the deterministic currentSummary in the accordion header.
  expect(html).toContain("Evidence-oriented decisions across two build segments.");
  const decisionSection = html.slice(html.indexOf("profile-decision-record-list-scroll"), html.indexOf("profile-relationship-list-scroll"));
  expect(decisionSection).toContain("Segment #2");
  expect(decisionSection).toContain("Segment #1");
  expect(decisionSection.indexOf("Segment #2")).toBeLessThan(decisionSection.indexOf("Segment #1"));
  expect(decisionSection).toContain("Release scope tradeoff");
  expect(decisionSection).toContain("Deferred the analytics panel so the release review kept its evidence checklist.");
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

test("profile preview domain badges render tri-state statuses with no-evidence tooltip", () => {
  const html = renderProfilePreviewContent({
    ...activePreviewResponse(),
    sectionStatuses: {
      role_profile: "extracted",
      dialogue_style: "empty_no_evidence",
      decision_action: "failed_provider",
      relationship_memory: "failed_validation"
    },
    noEvidenceReasons: {
      dialogue_style: "No dialogue style evidence in build scope."
    }
  });

  expect(html).toContain("Domain extraction status");
  expect(html).toContain("Role &amp; Identity: Has content");
  expect(html).toContain("Dialogue Style: No evidence");
  expect(html).toContain("Decision / Action: Extraction failed");
  expect(html).toContain("Relationships: Extraction failed");
  // topic_memory absent from the map falls back to the neutral built-not state.
  expect(html).toContain("Topics: Not built");
  // Persisted no-evidence reason is rendered as a native tooltip, never a raw source quote.
  expect(html).toContain('title="No dialogue style evidence in build scope."');
});

test("profile preview domain badges fall back to neutral built-not state without run statuses", () => {
  const html = renderProfilePreviewContent(activePreviewResponse());

  expect(html).toContain("Domain extraction status");
  expect(html).toContain("Role &amp; Identity: Not built");
  expect(html).toContain("Dialogue Style: Not built");
  expect(html).toContain("Decision / Action: Not built");
  expect(html).toContain("Relationships: Not built");
  expect(html).toContain("Topics: Not built");
  expect(html).not.toContain("Has content");
  expect(html).not.toContain("No evidence");
  expect(html).not.toContain("Extraction failed");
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
        currentSummary: "Evidence-oriented decisions across two build segments.",
        records: [
          {
            entryId: "decision_record_2",
            importOrdinal: 2,
            sourceDocumentIds: ["src_recent"],
            subject: "Release scope tradeoff",
            summary: "Cut scope to protect the review window.",
            content: "Deferred the analytics panel so the release review kept its evidence checklist."
          },
          {
            entryId: "decision_record_1",
            importOrdinal: 1,
            sourceDocumentIds: ["src_first"],
            subject: "Early planning stance",
            summary: "Anchored planning on documented blockers.",
            content: "Listed blockers before committing the first milestone plan."
          }
        ]
      },
      relationshipMemories: [
        {
          counterpartRoleId: "role_context",
          currentSummary: "Works with Bob Context.",
          entries: [
            {
              entryId: "relationship_entry_2",
              importOrdinal: 2,
              sourceDocumentIds: ["src_recent"],
              summary: "Latest layer: coordinates release planning with Bob Context.",
              knownFactsAboutCounterpart: [{ factId: "fact_counterpart", statement: "Bob contributes context." }],
              interactionPatterns: [{ patternId: "pattern_interaction", summary: "Alice Target asks Bob Context for constraints." }],
              relationshipBoundaries: [{ patternId: "pattern_relationship_boundary", summary: "Keep decisions with Alice Target." }],
              perceivedCounterpartView: [
                { viewId: "view_recent", statement: "Bob sees Alice as the decision owner.", evidenceRefs: [{ messageId: "msg_view", quote: "RAW_SOURCE_QUOTE" }] }
              ]
            },
            {
              entryId: "relationship_entry_1",
              importOrdinal: 1,
              sourceDocumentIds: ["src_first"],
              summary: "First layer: early alignment with Bob Context.",
              knownFactsAboutCounterpart: [{ factId: "fact_counterpart_early", statement: "Bob owned early scoping." }],
              interactionPatterns: [{ patternId: "pattern_interaction_early", summary: "Alice Target checked scope with Bob Context." }],
              relationshipBoundaries: []
            }
          ]
        }
      ],
      topicMemories: [
        {
          topicKey: "planning",
          normalizedTopic: "Planning",
          currentSummary: "Cares about concrete plans.",
          entries: [
            {
              entryId: "topic_entry_2",
              importOrdinal: 2,
              sourceDocumentIds: ["src_recent"],
              summary: "Latest layer: tracks implementation phases.",
              stanceOrPreference: [{ patternId: "pattern_topic_stance", summary: "Prefers ordered next steps." }],
              ongoingThreads: [{ patternId: "pattern_topic_thread", summary: "Tracks implementation phases." }]
            },
            {
              entryId: "topic_entry_1",
              importOrdinal: 1,
              sourceDocumentIds: ["src_first"],
              summary: "First layer: early planning notes.",
              stanceOrPreference: [{ patternId: "pattern_topic_stance_early", summary: "Wanted a rough outline first." }],
              ongoingThreads: []
            }
          ]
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
