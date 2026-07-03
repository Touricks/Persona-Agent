// Role Registry render and helper tests for source speaker binding UI states.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type { SourceBindingSummary, SourceSpeaker } from "@persona-memory/contracts";
import {
  buildConfirmSpeakerBindingRequest,
  canCommitDraftDecisions,
  countValidDraftDecisions,
  RoleRegistryContent,
  splitSourcesByBindingStatus,
  validateRoleDisplayName,
  type SpeakerDraftDecisionMap
} from "./RoleRegistryPage";
import type { RoleBindingReadyState } from "./role-binding-client";

test("role registry renders target and context people with editable fields", () => {
  const html = renderRoleRegistry({ draftDecisions: completeDraftDecisions() });

  expect(html).toContain("Target people");
  expect(html).toContain("Context people");
  expect(html).toContain("data-testid=\"role-class-list-target\"");
  expect(html).toContain("data-testid=\"role-class-list-context\"");
  expect(html).toContain("Alice Persona");
  expect(html).toContain("Alice owns the persona profile");
  expect(html).toContain("Bob Context");
  expect(html).toContain("Bob appears in relationship memory");
  expect(html).toContain("aria-label=\"Role actions\"");
  expect(html).not.toContain("createdAt");
  expect(html).not.toContain("updatedAt");
  expect(html).not.toContain("Other roles");
});

test("role card action menu trigger exposes menu semantics for every rendered role", () => {
  const html = renderRoleRegistry({ draftDecisions: completeDraftDecisions() });

  expect(countOccurrences(html, "aria-label=\"Role actions\"")).toBe(2);
  expect(countOccurrences(html, "aria-haspopup=\"menu\"")).toBe(2);
  expect(html).not.toContain(">Edit<");
});

test("role registry splits pending sources from processed source history", () => {
  const html = renderRoleRegistry({ draftDecisions: completeDraftDecisions() });
  const split = splitSourcesByBindingStatus(readyState().sources);

  expect(html).toContain("Pending source queue");
  expect(html).toContain("data-testid=\"source-list-item-source_pending\"");
  expect(html).toContain("data-testid=\"processed-source-card-source_processed\"");
  expect(html).toContain("pending_feishu.txt");
  expect(html).toContain("Delete pending source");
  expect(html).toContain("Processed source history");
  expect(html).toContain("processed_feishu.txt");
  expect(countOccurrences(html, "Processed source history")).toBe(1);
  expect(html).not.toContain(">source_pending<");
  expect(html).not.toContain(">source_processed<");
  expect(split.pendingSources.map((source) => source.sourceDocumentId)).toEqual(["source_pending"]);
  expect(split.processedSources.map((source) => source.sourceDocumentId)).toEqual(["source_processed"]);
});

test("processed source panel shows source history metadata without raw text", () => {
  const processedState = {
    ...readyState(),
    selectedSourceDocumentId: "source_processed",
    sourceSpeakers: [],
    bindings: []
  };
  const html = renderRoleRegistry({ draftDecisions: {}, state: processedState });

  expect(html).toContain("Source binding locked");
  expect(countOccurrences(html, "Processed source history")).toBe(1);
  expect(html).toContain("processed_feishu.txt");
  expect(html).toContain("Processed source metadata remains in history");
  expect(html).toContain("Binding locked");
  expect(html).not.toContain("sample 1");
  expect(html).not.toContain("sample 2");
});

test("speaker panel renders five decisions and removes legacy action buttons", () => {
  const html = renderRoleRegistry({ draftDecisions: completeDraftDecisions() });

  expect(html).toContain("data-testid=\"binding-decision-control-speaker_one\"");
  expect(html).toContain("Existing target");
  expect(html).toContain("New target");
  expect(html).toContain("Existing context");
  expect(html).toContain("New context");
  expect(html).toContain("Other");
  expect(html).toContain("Target = gets a full Persona profile and can chat.");
  expect(html).toContain("Context = appears only inside a target");
  expect(html).toContain("Other = excluded from profile building.");
  expect(html).not.toContain("Unknown");
  expect(html).not.toContain("Ignore");
  expect(html).not.toContain("Create other");
  expect(html).not.toContain("Bind 说话人");
  expect(html).not.toContain("Bind Existing Role");
});

test("ready content keeps draft decisions visible after a failed commit can preserve local draft state", () => {
  const html = renderRoleRegistry({
    draftDecisions: {
      speaker_one: { kind: "create_new_context", displayName: "Draft Context", note: "Draft note" },
      speaker_two: { kind: "other" }
    }
  });

  expect(html).toContain("Draft Context");
  expect(html).toContain("Draft note");
  expect(html).toContain("Commit bindings");
});

test("role registry renders empty source and API error states", () => {
  const emptyHtml = renderToStaticMarkup(
    <RoleRegistryContent
      expandListsForServerRender
      draftDecisions={{}}
      mutationKind="idle"
      onCommitBindings={vi.fn()}
      onDraftDecisionChange={vi.fn()}
      onRequestDeleteSource={vi.fn()}
      onSelectSource={vi.fn()}
      onStartRoleEdit={vi.fn()}
      state={{ status: "ready", sources: [], roles: [], sourceSpeakers: [], bindings: [] }}
    />
  );
  const errorHtml = renderToStaticMarkup(
    <RoleRegistryContent
      expandListsForServerRender
      draftDecisions={{}}
      mutationKind="idle"
      onCommitBindings={vi.fn()}
      onDraftDecisionChange={vi.fn()}
      onRequestDeleteSource={vi.fn()}
      onSelectSource={vi.fn()}
      onStartRoleEdit={vi.fn()}
      state={{
        status: "error",
        errorCode: "API_DEPENDENCY_MISSING",
        message: "Role binding service is not configured.",
        statusCode: 503
      }}
    />
  );

  expect(emptyHtml).toContain("No pending sources.");
  expect(emptyHtml).toContain("No processed sources.");
  expect(emptyHtml).toContain("Select a pending source to bind source speakers.");
  expect(errorHtml).toContain("API_DEPENDENCY_MISSING");
  expect(errorHtml).toContain("Role binding service is not configured.");
});

test("speaker draft helpers require every speaker to have one valid decision", () => {
  const sourceSpeakers = bindingSourceSpeakers();
  const invalidDrafts: SpeakerDraftDecisionMap = {
    speaker_one: { kind: "bind_existing_target", roleId: "role_target" },
    speaker_two: { kind: "create_new_target", displayName: "  ", note: "" }
  };
  const completeDrafts: SpeakerDraftDecisionMap = {
    speaker_one: { kind: "bind_existing_target", roleId: "role_target" },
    speaker_two: { kind: "create_new_target", displayName: "Created Target", note: "" },
    speaker_three: { kind: "bind_existing_context", roleId: "role_context" },
    speaker_four: { kind: "create_new_context", displayName: "Created Context", note: "Context note" },
    speaker_five: { kind: "other" }
  };

  expect(validateRoleDisplayName(" ")).toBe("displayName is required.");
  expect(countValidDraftDecisions(sourceSpeakers, invalidDrafts)).toBe(1);
  expect(canCommitDraftDecisions(sourceSpeakers, invalidDrafts)).toBe(false);
  expect(canCommitDraftDecisions(sourceSpeakers, completeDrafts)).toBe(true);
  expect(buildConfirmSpeakerBindingRequest(sourceSpeakers, completeDrafts)).toEqual({
    decisions: [
      { sourceSpeakerId: "speaker_one", decision: "bind_existing_target", roleId: "role_target" },
      { sourceSpeakerId: "speaker_two", decision: "create_new_target", displayName: "Created Target" },
      { sourceSpeakerId: "speaker_three", decision: "bind_existing_context", roleId: "role_context" },
      { sourceSpeakerId: "speaker_four", decision: "create_new_context", displayName: "Created Context", note: "Context note" },
      { sourceSpeakerId: "speaker_five", decision: "other" }
    ]
  });
});

// Renders Role Registry ready state with default no-op callbacks.
function renderRoleRegistry({
  draftDecisions,
  state = readyState()
}: {
  draftDecisions: SpeakerDraftDecisionMap;
  state?: RoleBindingReadyState;
}): string {
  return renderToStaticMarkup(
    <RoleRegistryContent
      expandListsForServerRender
      draftDecisions={draftDecisions}
      mutationKind="idle"
      onCommitBindings={vi.fn()}
      onDraftDecisionChange={vi.fn()}
      onRequestDeleteSource={vi.fn()}
      onSelectSource={vi.fn()}
      onStartRoleEdit={vi.fn()}
      state={state}
    />
  );
}

// Counts literal substring occurrences in server-rendered HTML.
function countOccurrences(value: string, needle: string): number {
  return value.split(needle).length - 1;
}

// Builds a ready role binding state fixture for static render tests.
function readyState(): RoleBindingReadyState {
  return {
    status: "ready",
    selectedSourceDocumentId: "source_pending",
    sources: [pendingSource(), processedSource()],
    roles: [
      {
        id: "role_target",
        workspaceId: "workspace_web_test",
        displayName: "Alice Persona",
        note: "Alice owns the persona profile",
        aliases: ["Alice"],
        profileClass: "target",
        createdAt: "2026-06-30T08:00:00.000Z",
        updatedAt: "2026-06-30T08:10:00.000Z"
      },
      {
        id: "role_context",
        workspaceId: "workspace_web_test",
        displayName: "Bob Context",
        note: "Bob appears in relationship memory",
        aliases: ["Bob"],
        profileClass: "context",
        createdAt: "2026-06-30T08:02:00.000Z",
        updatedAt: "2026-06-30T08:12:00.000Z"
      }
    ],
    sourceSpeakers: bindingSourceSpeakers().slice(0, 2),
    bindings: [
      {
        id: "binding_web_test",
        workspaceId: "workspace_web_test",
        sourceDocumentId: "source_pending",
        sourceSpeakerId: "speaker_one",
        workspaceRoleId: "role_target",
        action: "bind_existing_target",
        status: "confirmed",
        confirmedByUser: true,
        updatedAt: "2026-06-30T08:10:00.000Z"
      }
    ]
  };
}

// Builds the default complete draft state for the active source.
function completeDraftDecisions(): SpeakerDraftDecisionMap {
  return {
    speaker_one: { kind: "bind_existing_target", roleId: "role_target" },
    speaker_two: { kind: "other" }
  };
}

// Builds source speaker fixtures for commit helper tests.
function bindingSourceSpeakers(): SourceSpeaker[] {
  return ["one", "two", "three", "four", "five"].map((suffix, index) => ({
    id: `speaker_${suffix}`,
    workspaceId: "workspace_web_test",
    sourceDocumentId: "source_pending",
    sourceSpeakerLabel: `Speaker ${index + 1}`,
    sampleText: `sample ${index + 1}`,
    messageCount: index + 1,
    createdAt: "2026-06-30T08:00:00.000Z"
  }));
}

// Builds one pending source summary fixture.
function pendingSource(): SourceBindingSummary {
  return {
    sourceDocumentId: "source_pending",
    filename: "pending_feishu.txt",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    bindingStatus: "pending",
    canDelete: true,
    speakerCount: 2,
    confirmedBindingCount: 1,
    canonicalMessageCount: 12,
    createdAt: "2026-06-30T08:00:00.000Z"
  };
}

// Builds one processed source summary fixture.
function processedSource(): SourceBindingSummary {
  return {
    sourceDocumentId: "source_processed",
    filename: "processed_feishu.txt",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    bindingStatus: "processed",
    canDelete: false,
    speakerCount: 2,
    confirmedBindingCount: 2,
    canonicalMessageCount: 20,
    createdAt: "2026-06-30T08:30:00.000Z"
  };
}
