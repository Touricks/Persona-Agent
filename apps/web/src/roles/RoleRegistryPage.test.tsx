// Role Registry render and helper tests for source speaker binding UI states.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type { SourceBindingSummary, SourceSpeaker, SpeakerBindingDraft } from "@persona-memory/contracts";
import {
  buildDraftPersonOptions,
  canCommitSavedDrafts,
  countSavedDrafts,
  draftDecisionToSaveRequest,
  duplicateDisplayNameError,
  knownPersonDecision,
  knownPersonValue,
  ProcessedSourcePanel,
  RoleRegistryContent,
  scrollBindingPanelIntoView,
  SourceListItem,
  speakerDraftStatus,
  splitSourcesByBindingStatus,
  validateRoleDisplayName,
  type SpeakerDraftDecisionMap
} from "./RoleRegistryPage";
import type { RoleBindingReadyState } from "./role-binding-client";
import i18n from "../i18n/config";

// Fixed English roles TFunction for helper tests that thread t into pure functions.
const rolesT = i18n.getFixedT("en", "roles");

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

test("people section shows the create-person button only when a create handler is provided", () => {
  const withHandler = renderToStaticMarkup(
    <RoleRegistryContent
      expandListsForServerRender
      draftDecisions={completeDraftDecisions()}
      mutationKind="idle"
      onCommitBindings={vi.fn()}
      onCreatePerson={vi.fn()}
      onDraftDecisionChange={vi.fn()}
      onRequestDeleteSource={vi.fn()}
      onSaveSpeakerDraft={vi.fn()}
      onSelectSource={vi.fn()}
      onStartRoleEdit={vi.fn()}
      speakerDraftErrors={{}}
      state={readyState()}
    />
  );
  const withoutHandler = renderRoleRegistry({ draftDecisions: completeDraftDecisions() });

  expect(withHandler).toContain("data-testid=\"create-person-button\"");
  expect(withHandler).toContain("Create person");
  expect(withHandler).toContain('data-testid="roles-people-overview-title"');
  expect(withHandler).toContain('aria-controls="roles-people-overview-content" aria-expanded="true"');
  expect(withHandler).toContain('data-testid="roles-workspace-layout"');
  expect(withHandler).toContain('data-container-query-min-width="1040"');
  expect(withoutHandler).not.toContain("data-testid=\"create-person-button\"");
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
  expect(html).not.toContain("Delete pending source");
  expect(html).toContain("Processed source history");
  expect(html).toContain("processed_feishu.txt");
  expect(countOccurrences(html, "Processed source history")).toBe(1);
  expect(html).not.toContain(">source_pending<");
  expect(html).not.toContain(">source_processed<");
  expect(split.pendingSources.map((source) => source.sourceDocumentId)).toEqual(["source_pending"]);
  expect(split.processedSources.map((source) => source.sourceDocumentId)).toEqual(["source_processed"]);
});

test("pending source item renders only filename until expanded", () => {
  const html = renderToStaticMarkup(
    <SourceListItem expanded={false} onRequestDeleteSource={vi.fn()} onSelectSource={vi.fn()} selected={false} source={pendingSource()} />
  );

  expect(html).toContain("pending_feishu.txt");
  expect(html).not.toContain("Imported 2026-06-30T08:00:00.000Z");
  expect(html).not.toContain("parsed");
  expect(html).not.toContain("1/2 bound");
  expect(html).not.toContain("12 messages");
  expect(html).not.toContain("Select source");
  expect(html).not.toContain("Delete pending source");
});

test("expanded pending source item renders binding metadata and actions", () => {
  const html = renderToStaticMarkup(
    <SourceListItem expanded onRequestDeleteSource={vi.fn()} onSelectSource={vi.fn()} selected source={pendingSource()} />
  );

  expect(html).toContain("pending_feishu.txt");
  expect(html).toContain("Imported 2026-06-30T08:00:00.000Z");
  expect(html).toContain("parsed");
  expect(html).toContain("1/2 bound");
  expect(html).toContain("12 messages");
  expect(html).toContain("Select source");
  expect(html).toContain("Delete pending source");
});

test("processed source panel shows source history metadata without raw text", () => {
  const processedState = {
    ...readyState(),
    selectedSourceDocumentId: "source_processed",
    sourceSpeakers: [],
    bindings: [],
    bindingDrafts: []
  };
  const html = renderRoleRegistry({ draftDecisions: {}, state: processedState });

  expect(html).toContain("Source binding locked");
  expect(countOccurrences(html, "Processed source history")).toBe(1);
  expect(html).toContain("processed_feishu.txt");
  expect(html).toContain("Processed source metadata remains in history");
  expect(html).toContain("Binding locked");
  expect(html).toContain("No source speakers recorded for this source.");
  expect(html).not.toContain("sample 1");
  expect(html).not.toContain("sample 2");
});

test("selected processed source shows the Viewing label while staying clickable (fix 087)", () => {
  const selectedHtml = renderToStaticMarkup(
    <ProcessedSourcePanel onSelectSource={vi.fn()} selected source={processedSource()} />
  );
  const unselectedHtml = renderToStaticMarkup(
    <ProcessedSourcePanel onSelectSource={vi.fn()} selected={false} source={processedSource()} />
  );

  expect(selectedHtml).toContain(">Viewing</button>");
  expect(selectedHtml).not.toContain("View history");
  // Selected panels still render an enabled button (no disabled attribute) so repeat clicks re-trigger the scroll+highlight feedback.
  expect(selectedHtml).not.toContain("disabled=\"\"");
  expect(unselectedHtml).toContain(">View history</button>");
  expect(unselectedHtml).not.toContain("Viewing");
});

test("scrollBindingPanelIntoView scrolls the panel node and tolerates a missing ref (fix 087)", () => {
  const scrollIntoView = vi.fn();
  const node = { scrollIntoView } as unknown as HTMLElement;

  scrollBindingPanelIntoView(node);
  expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });

  expect(() => scrollBindingPanelIntoView(null)).not.toThrow();
});

test("processed source panel lists committed binding history per speaker", () => {
  const processedState = {
    ...readyState(),
    selectedSourceDocumentId: "source_processed",
    sourceSpeakers: bindingSourceSpeakers().slice(0, 2),
    bindings: [
      {
        id: "binding_history_target",
        workspaceId: "workspace_web_test",
        sourceDocumentId: "source_processed",
        sourceSpeakerId: "speaker_one",
        workspaceRoleId: "role_target",
        action: "bind_existing_target" as const,
        status: "confirmed" as const,
        confirmedByUser: true,
        updatedAt: "2026-06-30T08:10:00.000Z"
      },
      {
        id: "binding_history_other",
        workspaceId: "workspace_web_test",
        sourceDocumentId: "source_processed",
        sourceSpeakerId: "speaker_two",
        action: "other" as const,
        status: "confirmed" as const,
        confirmedByUser: true,
        updatedAt: "2026-06-30T08:11:00.000Z"
      }
    ],
    bindingDrafts: []
  };
  const html = renderRoleRegistry({ draftDecisions: {}, state: processedState });

  expect(html).toContain("data-testid=\"binding-history-list\"");
  expect(html).toContain("data-testid=\"binding-history-row-speaker_one\"");
  expect(html).toContain("data-testid=\"binding-history-row-speaker_two\"");
  expect(html).toContain("Alice Persona");
  expect(html).toContain("Other · excluded");
  expect(html).not.toContain("sample 1");
  expect(html).not.toContain("Save draft");
  expect(html).not.toContain("Commit bindings");
});

test("speaker accordion summary shows name, message count, and draft state without legacy actions", () => {
  const html = renderRoleRegistry({ draftDecisions: completeDraftDecisions() });

  expect(html).toContain("data-testid=\"binding-decision-control-speaker_one\"");
  expect(html).toContain("Speaker 1");
  expect(html).toContain("1 messages");
  expect(html).toContain("Existing target");
  expect(html).toContain("New target");
  expect(html).toContain("Existing context");
  expect(html).toContain("New context");
  expect(html).toContain("Other");
  expect(html).toContain("Save draft");
  expect(html).toContain("data-testid=\"save-binding-draft-speaker_one\"");
  expect(html).toContain("Target = gets a full Persona profile and can chat.");
  expect(html).toContain("Context = appears only inside a target");
  expect(html).toContain("Other = excluded from profile building.");
  expect(html).toContain("Save each speaker to keep drafts across refresh");
  expect(html).not.toContain("Draft person</button>");
  expect(html).not.toContain("Unknown");
  expect(html).not.toContain("Ignore");
  expect(html).not.toContain("Create other");
  expect(html).not.toContain("Bind Existing Role");
});

test("existing target stays enabled and lists draft people when only draft persons exist", () => {
  const state = {
    ...readyState(),
    roles: [],
    bindingDrafts: [createNewDraft("speaker_one", "Draft Person"), otherDraft("speaker_two")]
  };
  const html = renderRoleRegistry({
    draftDecisions: {
      speaker_one: { kind: "create_new_target", displayName: "Draft Person", note: "" },
      speaker_two: { kind: "bind_draft_person", originSourceSpeakerId: "speaker_one" }
    },
    state
  });
  // Scope to speaker_two: speaker_one's own draft is excluded from its own options, so its button stays disabled.
  const speakerTwoSection = html.slice(html.indexOf("binding-decision-control-speaker_two"));
  const targetButtonChunk = speakerTwoSection.split("<button").find((chunk) => chunk.includes(">Existing target<"));
  const contextButtonChunk = speakerTwoSection.split("<button").find((chunk) => chunk.includes(">Existing context<"));

  expect(targetButtonChunk).toBeDefined();
  expect(targetButtonChunk).not.toContain("Mui-disabled");
  expect(contextButtonChunk).toBeDefined();
  expect(contextButtonChunk).toContain("Mui-disabled");
  expect(html).toContain("Existing target person");
  expect(html).toContain("Draft Person · draft · from Speaker 1");
});

test("speaker accordion shows saved and unsaved draft chips against server drafts", () => {
  const savedHtml = renderRoleRegistry({
    draftDecisions: {
      speaker_one: { kind: "create_new_target", displayName: "Draft Person", note: "" },
      speaker_two: { kind: "other" }
    },
    state: { ...readyState(), bindingDrafts: [createNewDraft("speaker_one", "Draft Person"), otherDraft("speaker_two")] }
  });

  expect(savedHtml).toContain("Draft saved");
  expect(savedHtml).toContain("2/2 speakers saved");

  const unsavedHtml = renderRoleRegistry({
    draftDecisions: {
      speaker_one: { kind: "create_new_target", displayName: "Renamed Person", note: "" },
      speaker_two: { kind: "other" }
    },
    state: { ...readyState(), bindingDrafts: [createNewDraft("speaker_one", "Draft Person"), otherDraft("speaker_two")] }
  });

  expect(unsavedHtml).toContain("Unsaved changes");
  expect(unsavedHtml).toContain("1/2 speakers saved");
});

test("ready content keeps local draft field values visible inside the accordion body", () => {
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

test("duplicate create_new names render the registered-name error against roles and sibling drafts", () => {
  const html = renderRoleRegistry({
    draftDecisions: {
      speaker_one: { kind: "create_new_target", displayName: "Alice Persona", note: "" },
      speaker_two: { kind: "other" }
    }
  });

  expect(html).toContain("This name is already registered.");

  const roles = readyState().roles;
  expect(
    duplicateDisplayNameError("speaker_one", { kind: "create_new_target", displayName: "Alice Persona", note: "" }, roles, {}, rolesT)
  ).toBe("This name is already registered.");
  expect(
    duplicateDisplayNameError(
      "speaker_two",
      { kind: "create_new_target", displayName: "Fresh Person", note: "" },
      roles,
      { speaker_one: { kind: "create_new_context", displayName: "Fresh Person", note: "" } },
      rolesT
    )
  ).toBe("This name is already registered.");
  expect(
    duplicateDisplayNameError(
      "speaker_one",
      { kind: "create_new_target", displayName: "Fresh Person", note: "" },
      roles,
      { speaker_one: { kind: "create_new_target", displayName: "Fresh Person", note: "" } },
      rolesT
    )
  ).toBeUndefined();
});

test("saved create_new drafts appear inside the existing-person select for other speakers", () => {
  const drafts = [createNewDraft("speaker_one", "Draft Person")];
  const options = buildDraftPersonOptions(bindingSourceSpeakers(), drafts, "speaker_two");

  expect(options).toEqual([
    {
      originSourceSpeakerId: "speaker_one",
      originSpeakerLabel: "Speaker 1",
      displayName: "Draft Person",
      profileClass: "target"
    }
  ]);
  expect(buildDraftPersonOptions(bindingSourceSpeakers(), drafts, "speaker_one")).toEqual([]);

  const html = renderRoleRegistry({
    draftDecisions: {
      speaker_one: { kind: "create_new_target", displayName: "Draft Person", note: "" },
      speaker_two: { kind: "bind_draft_person", originSourceSpeakerId: "speaker_one" }
    },
    state: { ...readyState(), bindingDrafts: [createNewDraft("speaker_one", "Draft Person")] }
  });
  expect(html).toContain("Existing target person");
  expect(html).toContain("Draft Person · draft · from Speaker 1");
});

test("known-person select values round-trip between decisions and encoded options", () => {
  const draftPersons = [
    { originSourceSpeakerId: "speaker_one", originSpeakerLabel: "Speaker 1", displayName: "Draft Person", profileClass: "target" as const }
  ];

  expect(knownPersonDecision("target", "role:role_target")).toEqual({ kind: "bind_existing_target", roleId: "role_target" });
  expect(knownPersonDecision("context", "role:role_context")).toEqual({ kind: "bind_existing_context", roleId: "role_context" });
  expect(knownPersonDecision("target", "draft:speaker_one")).toEqual({ kind: "bind_draft_person", originSourceSpeakerId: "speaker_one" });
  expect(knownPersonValue({ kind: "bind_existing_target", roleId: "role_target" }, draftPersons)).toBe("role:role_target");
  expect(knownPersonValue({ kind: "bind_draft_person", originSourceSpeakerId: "speaker_one" }, draftPersons)).toBe("draft:speaker_one");
  expect(knownPersonValue({ kind: "bind_draft_person", originSourceSpeakerId: "speaker_gone" }, draftPersons)).toBe("");
  expect(knownPersonValue({ kind: "bind_existing_target", roleId: "" }, draftPersons)).toBe("");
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
      onSaveSpeakerDraft={vi.fn()}
      onSelectSource={vi.fn()}
      onStartRoleEdit={vi.fn()}
      speakerDraftErrors={{}}
      state={{ status: "ready", sources: [], roles: [], sourceSpeakers: [], bindings: [], bindingDrafts: [] }}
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
      onSaveSpeakerDraft={vi.fn()}
      onSelectSource={vi.fn()}
      onStartRoleEdit={vi.fn()}
      speakerDraftErrors={{}}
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

test("commit gating requires every speaker to have a saved server draft with no unsaved edits", () => {
  const sourceSpeakers = bindingSourceSpeakers().slice(0, 2);
  const serverDrafts = [createNewDraft("speaker_one", "Draft Person"), otherDraft("speaker_two")];
  const savedDecisions: SpeakerDraftDecisionMap = {
    speaker_one: { kind: "create_new_target", displayName: "Draft Person", note: "" },
    speaker_two: { kind: "other" }
  };
  const editedDecisions: SpeakerDraftDecisionMap = {
    ...savedDecisions,
    speaker_one: { kind: "create_new_target", displayName: "Renamed Person", note: "" }
  };

  expect(validateRoleDisplayName(" ")).toBe("displayName is required.");
  expect(speakerDraftStatus(savedDecisions.speaker_one, serverDrafts[0])).toBe("saved");
  expect(speakerDraftStatus(editedDecisions.speaker_one, serverDrafts[0])).toBe("unsaved");
  expect(speakerDraftStatus(undefined, undefined)).toBe("missing");
  expect(countSavedDrafts(sourceSpeakers, savedDecisions, serverDrafts)).toBe(2);
  expect(canCommitSavedDrafts(sourceSpeakers, savedDecisions, serverDrafts)).toBe(true);
  expect(canCommitSavedDrafts(sourceSpeakers, editedDecisions, serverDrafts)).toBe(false);
  expect(canCommitSavedDrafts(sourceSpeakers, savedDecisions, [serverDrafts[0] as SpeakerBindingDraft])).toBe(false);
});

test("draft decisions convert into the draft save request payload", () => {
  expect(draftDecisionToSaveRequest({ kind: "bind_existing_target", roleId: "role_target" })).toEqual({
    decision: "bind_existing_target",
    roleId: "role_target"
  });
  expect(draftDecisionToSaveRequest({ kind: "create_new_target", displayName: " Created Target ", note: "" })).toEqual({
    decision: "create_new_target",
    displayName: "Created Target"
  });
  expect(draftDecisionToSaveRequest({ kind: "create_new_context", displayName: "Created Context", note: "Context note" })).toEqual({
    decision: "create_new_context",
    displayName: "Created Context",
    note: "Context note"
  });
  expect(draftDecisionToSaveRequest({ kind: "bind_draft_person", originSourceSpeakerId: "speaker_one" })).toEqual({
    decision: "bind_draft_person",
    originSourceSpeakerId: "speaker_one"
  });
  expect(draftDecisionToSaveRequest({ kind: "other" })).toEqual({ decision: "other" });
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
      onSaveSpeakerDraft={vi.fn()}
      onSelectSource={vi.fn()}
      onStartRoleEdit={vi.fn()}
      speakerDraftErrors={{}}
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
    ],
    bindingDrafts: []
  };
}

// Builds the default complete draft state for the active source.
function completeDraftDecisions(): SpeakerDraftDecisionMap {
  return {
    speaker_one: { kind: "bind_existing_target", roleId: "role_target" },
    speaker_two: { kind: "other" }
  };
}

// Builds one saved create_new_target server draft fixture.
function createNewDraft(sourceSpeakerId: string, displayName: string): SpeakerBindingDraft {
  return {
    id: `draft_${sourceSpeakerId}`,
    workspaceId: "workspace_web_test",
    sourceDocumentId: "source_pending",
    sourceSpeakerId,
    decision: "create_new_target",
    displayName,
    note: "",
    updatedAt: "2026-06-30T08:20:00.000Z"
  };
}

// Builds one saved other-decision server draft fixture.
function otherDraft(sourceSpeakerId: string): SpeakerBindingDraft {
  return {
    id: `draft_${sourceSpeakerId}`,
    workspaceId: "workspace_web_test",
    sourceDocumentId: "source_pending",
    sourceSpeakerId,
    decision: "other",
    note: "",
    updatedAt: "2026-06-30T08:21:00.000Z"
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
