// Client-rendered workspace Role Registry and source-level speaker binding page.

"use client";

import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormHelperText,
  Grid,
  InputLabel,
  LinearProgress,
  ListSubheader,
  Menu,
  MenuItem as MuiMenuItem,
  MenuItem,
  IconButton,
  Select,
  Stack,
  TextField,
  Typography
} from "@mui/material";
import type { TFunction } from "i18next";
import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import type {
  SaveSpeakerBindingDraftRequest,
  SourceBindingSummary,
  SourceSpeaker,
  SpeakerBindingDraft,
  SpeakerRoleBinding,
  WorkspaceRole
} from "@persona-memory/contracts";
import { useTranslation } from "../i18n/config";
import { AppShell } from "../shell/AppShell";
import { BoundedScrollPane } from "../shell/BoundedScrollPane";
import { CollapsiblePanel } from "../shell/CollapsiblePanel";
import { collapsiblePanelStorageKey, readCollapsiblePanelExpanded, writeCollapsiblePanelExpanded } from "../shell/collapsible-panel-storage";
import { ExpandableListSection } from "../shell/ExpandableListSection";
import { PageScrollShell } from "../shell/PageScrollShell";
import { CreatePersonDialog } from "./CreatePersonDialog";
import {
  confirmSpeakerBinding,
  deletePendingSource,
  findConfirmedBinding,
  loadRoleBindingView,
  saveSpeakerBindingDraft,
  updateWorkspaceRole,
  type RoleBindingApiErrorState,
  type RoleBindingReadyState,
  type RoleBindingViewState
} from "./role-binding-client";

interface RoleRegistryPageProps {
  workspaceId: string;
  initialSourceDocumentId: string | undefined;
}

interface RoleRegistryContentProps {
  expandListsForServerRender?: boolean;
  expandedPendingSourceDocumentId?: string | undefined;
  // Ref + nonce that let source selection scroll the binding panel into view and flash it once (fix 087).
  bindingPanelRef?: RefObject<HTMLDivElement | null> | undefined;
  bindingPanelHighlightNonce?: number | undefined;
  state: RoleBindingViewState;
  draftDecisions: SpeakerDraftDecisionMap;
  mutationKind: RoleRegistryMutationKind;
  savingSpeakerId?: string | undefined;
  speakerDraftErrors: SpeakerDraftErrorMap;
  onCommitBindings(): void;
  onCreatePerson?: (() => void) | undefined;
  onDraftDecisionChange(sourceSpeakerId: string, decision: SpeakerDraftDecision): void;
  onRequestDeleteSource(source: SourceBindingSummary): void;
  onSaveSpeakerDraft(sourceSpeakerId: string): void;
  onSelectSource(sourceDocumentId: string): void;
  onStartRoleEdit(role: WorkspaceRole): void;
  workspaceId?: string | undefined;
}

interface RoleEditDraft {
  roleId: string;
  displayName: string;
  note: string;
}

type RoleRegistryMutationKind = "idle" | "committing" | "deleting_source" | "updating_role";

export type SpeakerDraftDecision =
  | { kind: "bind_existing_target"; roleId: string }
  | { kind: "create_new_target"; displayName: string; note: string }
  | { kind: "bind_existing_context"; roleId: string }
  | { kind: "create_new_context"; displayName: string; note: string }
  | { kind: "bind_draft_person"; originSourceSpeakerId: string }
  | { kind: "other" };

export type SpeakerDraftDecisionMap = Record<string, SpeakerDraftDecision | undefined>;

export type SpeakerDraftErrorMap = Record<string, RoleBindingApiErrorState | undefined>;

type CreateNewDraftDecision =
  | Extract<SpeakerDraftDecision, { kind: "create_new_target" }>
  | Extract<SpeakerDraftDecision, { kind: "create_new_context" }>;

// One saved create_new draft that other speakers in the same source can bind to.
export interface DraftPersonOption {
  originSourceSpeakerId: string;
  originSpeakerLabel: string;
  displayName: string;
  profileClass: WorkspaceRole["profileClass"];
}

interface SplitSourceBindingSummaries {
  pendingSources: SourceBindingSummary[];
  processedSources: SourceBindingSummary[];
}

// Builds the speaker decision option labels; must run inside a component so t() is resolvable.
function buildDecisionOptions(t: TFunction<"roles">): ReadonlyArray<{ kind: SpeakerDraftDecision["kind"]; label: string }> {
  return [
    { kind: "bind_existing_target", label: t("decision.existingTarget") },
    { kind: "create_new_target", label: t("decision.newTarget") },
    { kind: "bind_existing_context", label: t("decision.existingContext") },
    { kind: "create_new_context", label: t("decision.newContext") },
    { kind: "other", label: t("decision.other") }
  ];
}

// Renders the stateful Role Registry page inside the workspace shell.
export function RoleRegistryPage({ workspaceId, initialSourceDocumentId }: RoleRegistryPageProps): ReactNode {
  const { t } = useTranslation("roles");
  const [requestedSourceDocumentId, setRequestedSourceDocumentId] = useState(initialSourceDocumentId);
  const [viewState, setViewState] = useState<RoleBindingViewState>({ status: "loading" });
  const [draftDecisions, setDraftDecisions] = useState<SpeakerDraftDecisionMap>({});
  const [mutationKind, setMutationKind] = useState<RoleRegistryMutationKind>("idle");
  const [savingSpeakerId, setSavingSpeakerId] = useState<string>();
  const [speakerDraftErrors, setSpeakerDraftErrors] = useState<SpeakerDraftErrorMap>({});
  const [actionError, setActionError] = useState<RoleBindingApiErrorState>();
  const [roleEditDraft, setRoleEditDraft] = useState<RoleEditDraft>();
  const [roleEditValidationError, setRoleEditValidationError] = useState<string>();
  const [deleteSourceTarget, setDeleteSourceTarget] = useState<SourceBindingSummary>();
  const [expandedPendingSourceDocumentId, setExpandedPendingSourceDocumentId] = useState<string>();
  const [isCreatePersonOpen, setIsCreatePersonOpen] = useState(false);
  // Feedback plumbing for source selection: scroll the left binding panel into view and flash it once (fix 087).
  const bindingPanelRef = useRef<HTMLDivElement | null>(null);
  const [bindingPanelHighlightNonce, setBindingPanelHighlightNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setViewState({ status: "loading" });
    void loadRoleBindingView(workspaceId, requestedSourceDocumentId).then((nextState) => {
      if (!cancelled) {
        setViewState(nextState);
        if (nextState.status === "ready") {
          setDraftDecisions(buildInitialDraftDecisions(nextState.sourceSpeakers, nextState.bindings, nextState.bindingDrafts));
          setSpeakerDraftErrors({});
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [workspaceId, requestedSourceDocumentId]);

  // Selects a source, refreshes the binding view, and keeps the URL shareable.
  function handleSelectSource(sourceDocumentId: string): void {
    const selectedSource = viewState.status === "ready" ? viewState.sources.find((source) => source.sourceDocumentId === sourceDocumentId) : undefined;
    setExpandedPendingSourceDocumentId(selectedSource?.bindingStatus === "pending" ? sourceDocumentId : undefined);
    setRequestedSourceDocumentId(sourceDocumentId);
    setActionError(undefined);
    window.history.replaceState(null, "", `/workspaces/${encodeURIComponent(workspaceId)}/roles?sourceDocumentId=${encodeURIComponent(sourceDocumentId)}`);
    // Always give a deterministic click response, even when the selected source is unchanged (single-source no-op case).
    scrollBindingPanelIntoView(bindingPanelRef.current);
    setBindingPanelHighlightNonce((nonce) => nonce + 1);
  }

  // Stores one uncommitted speaker decision in local draft state.
  function handleDraftDecisionChange(sourceSpeakerId: string, decision: SpeakerDraftDecision): void {
    setDraftDecisions((current) => ({ ...current, [sourceSpeakerId]: decision }));
    setSpeakerDraftErrors((current) => ({ ...current, [sourceSpeakerId]: undefined }));
    setActionError(undefined);
  }

  // Saves one speaker's binding draft to the Product API so it survives refresh before commit.
  async function handleSaveSpeakerDraft(sourceSpeakerId: string): Promise<void> {
    if (viewState.status !== "ready" || viewState.selectedSourceDocumentId === undefined) {
      return;
    }
    const decision = draftDecisions[sourceSpeakerId];
    if (decision === undefined || !isDraftDecisionValid(decision)) {
      return;
    }

    setSavingSpeakerId(sourceSpeakerId);
    setActionError(undefined);
    const result = await saveSpeakerBindingDraft(
      workspaceId,
      viewState.selectedSourceDocumentId,
      sourceSpeakerId,
      draftDecisionToSaveRequest(decision)
    );
    if ("status" in result) {
      setSpeakerDraftErrors((current) => ({ ...current, [sourceSpeakerId]: result }));
      setSavingSpeakerId(undefined);
      return;
    }

    // Merge the saved draft into view state without reloading, so other speakers keep unsaved edits.
    setViewState((current) => {
      if (current.status !== "ready") {
        return current;
      }
      const nextDrafts = current.bindingDrafts.filter((draft) => draft.sourceSpeakerId !== sourceSpeakerId);
      nextDrafts.push(result.bindingDraft);
      return { ...current, bindingDrafts: nextDrafts };
    });
    setDraftDecisions((current) => ({ ...current, [sourceSpeakerId]: decisionFromServerDraft(result.bindingDraft) }));
    setSpeakerDraftErrors((current) => ({ ...current, [sourceSpeakerId]: undefined }));
    setSavingSpeakerId(undefined);
  }

  // Opens the role edit dialog with the current user-owned display fields.
  function handleStartRoleEdit(role: WorkspaceRole): void {
    setRoleEditDraft({ roleId: role.id, displayName: role.displayName, note: role.note });
    setRoleEditValidationError(undefined);
    setActionError(undefined);
  }

  // Closes the role edit dialog without mutating server state.
  function handleCloseRoleEdit(): void {
    if (mutationKind === "updating_role") {
      return;
    }

    setRoleEditDraft(undefined);
    setRoleEditValidationError(undefined);
  }

  // Saves role display fields through the Product API and refreshes registry state.
  async function handleSubmitRoleEdit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (roleEditDraft === undefined) {
      return;
    }

    const validationError = validateRoleDisplayName(roleEditDraft.displayName);
    if (validationError !== undefined) {
      setRoleEditValidationError(validationError);
      return;
    }

    setMutationKind("updating_role");
    setActionError(undefined);
    setRoleEditValidationError(undefined);
    const result = await updateWorkspaceRole(workspaceId, roleEditDraft.roleId, {
      displayName: roleEditDraft.displayName.trim(),
      note: roleEditDraft.note
    });
    if ("status" in result && result.status === "error") {
      if (result.errorCode === "ROLE_NOTE_TOO_LONG") {
        setRoleEditValidationError(result.message);
      }
      setActionError(result);
      setMutationKind("idle");
      return;
    }

    await reloadViewState(viewState.status === "ready" ? viewState.selectedSourceDocumentId : requestedSourceDocumentId);
    setRoleEditDraft(undefined);
    setMutationKind("idle");
  }

  // Opens the pending source deletion confirmation dialog.
  function handleRequestDeleteSource(source: SourceBindingSummary): void {
    setDeleteSourceTarget(source);
    setActionError(undefined);
  }

  // Closes the pending source deletion confirmation dialog.
  function handleCloseDeleteSource(): void {
    if (mutationKind === "deleting_source") {
      return;
    }

    setDeleteSourceTarget(undefined);
  }

  // Deletes one pending source and reloads the Role Registry read model.
  async function handleConfirmDeleteSource(): Promise<void> {
    if (deleteSourceTarget === undefined) {
      return;
    }

    setMutationKind("deleting_source");
    setActionError(undefined);
    const result = await deletePendingSource(workspaceId, deleteSourceTarget.sourceDocumentId);
    if ("status" in result && result.status === "error") {
      setActionError(result);
      setMutationKind("idle");
      return;
    }

    setDeleteSourceTarget(undefined);
    setDraftDecisions({});
    setRequestedSourceDocumentId(undefined);
    setExpandedPendingSourceDocumentId(undefined);
    window.history.replaceState(null, "", `/workspaces/${encodeURIComponent(workspaceId)}/roles`);
    await reloadViewState(undefined);
    setMutationKind("idle");
  }

  // Commits every saved server-side draft for the active source through the Product API.
  async function handleCommitBindings(): Promise<void> {
    if (viewState.status !== "ready" || viewState.selectedSourceDocumentId === undefined) {
      return;
    }
    if (!canCommitSavedDrafts(viewState.sourceSpeakers, draftDecisions, viewState.bindingDrafts)) {
      return;
    }

    setMutationKind("committing");
    setActionError(undefined);
    const result = await confirmSpeakerBinding(workspaceId, viewState.selectedSourceDocumentId);
    if ("status" in result && result.status === "error") {
      setActionError(result);
      setMutationKind("idle");
      return;
    }

    setDraftDecisions({});
    await reloadViewState(viewState.selectedSourceDocumentId);
    setMutationKind("idle");
  }

  // Opens the shared create-person dialog from the People section header.
  function handleOpenCreatePerson(): void {
    setActionError(undefined);
    setIsCreatePersonOpen(true);
  }

  // Closes the create-person dialog without mutating server state.
  function handleCloseCreatePerson(): void {
    setIsCreatePersonOpen(false);
  }

  // Refreshes the registry read model after a new person is created so the panels show it immediately.
  async function handlePersonCreated(): Promise<void> {
    setIsCreatePersonOpen(false);
    await reloadViewState(viewState.status === "ready" ? viewState.selectedSourceDocumentId : requestedSourceDocumentId);
  }

  // Reloads the current Role Registry API read model and rehydrates draft decisions from saved state.
  async function reloadViewState(sourceDocumentId: string | undefined): Promise<void> {
    const nextState = await loadRoleBindingView(workspaceId, sourceDocumentId);
    setViewState(nextState);
    if (nextState.status === "ready") {
      setDraftDecisions(buildInitialDraftDecisions(nextState.sourceSpeakers, nextState.bindings, nextState.bindingDrafts));
      setSpeakerDraftErrors({});
    }
  }

  return (
    <AppShell activeRoute="roles" workspaceId={workspaceId}>
      <PageScrollShell
        banner={
          actionError === undefined ? undefined : (
            <Alert severity="error" sx={{ mt: 2 }}>
              <Typography component="p" sx={{ fontWeight: 800 }}>
                {actionError.errorCode}
              </Typography>
              <Typography component="p">{actionError.message}</Typography>
            </Alert>
          )
        }
        header={
          <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
            {t("registry.heading")}
          </Typography>
        }
        screenLabel={t("registry.screenLabel")}
        widthMode="workspace"
      >
        <RoleRegistryContent
          bindingPanelHighlightNonce={bindingPanelHighlightNonce}
          bindingPanelRef={bindingPanelRef}
          draftDecisions={draftDecisions}
          expandedPendingSourceDocumentId={expandedPendingSourceDocumentId}
          mutationKind={mutationKind}
          onCommitBindings={() => {
            void handleCommitBindings();
          }}
          onCreatePerson={handleOpenCreatePerson}
          onDraftDecisionChange={handleDraftDecisionChange}
          onRequestDeleteSource={handleRequestDeleteSource}
          onSaveSpeakerDraft={(sourceSpeakerId) => {
            void handleSaveSpeakerDraft(sourceSpeakerId);
          }}
          onSelectSource={handleSelectSource}
          onStartRoleEdit={handleStartRoleEdit}
          savingSpeakerId={savingSpeakerId}
          speakerDraftErrors={speakerDraftErrors}
          state={viewState}
          workspaceId={workspaceId}
        />

        <RoleEditDialog
          draft={roleEditDraft}
          isSaving={mutationKind === "updating_role"}
          onClose={handleCloseRoleEdit}
          onDisplayNameChange={(displayName) => {
            setRoleEditDraft((current) => (current === undefined ? undefined : { ...current, displayName }));
            setRoleEditValidationError(undefined);
          }}
          onNoteChange={(note) => {
            setRoleEditDraft((current) => (current === undefined ? undefined : { ...current, note }));
            setRoleEditValidationError(undefined);
          }}
          onSubmit={(event) => {
            void handleSubmitRoleEdit(event);
          }}
          validationError={roleEditValidationError}
        />

        <DeleteSourceDialog
          isDeleting={mutationKind === "deleting_source"}
          onClose={handleCloseDeleteSource}
          onConfirm={() => {
            void handleConfirmDeleteSource();
          }}
          source={deleteSourceTarget}
        />

        <CreatePersonDialog
          onClose={handleCloseCreatePerson}
          onCreated={() => {
            void handlePersonCreated();
          }}
          open={isCreatePersonOpen}
          selfPersonExists={viewState.status === "ready" && viewState.roles.some((role) => role.identityKind === "user_self")}
          workspaceId={workspaceId}
        />
      </PageScrollShell>
    </AppShell>
  );
}

// Renders loading, error, empty, and data-ready Role Registry states.
export function RoleRegistryContent({
  state,
  draftDecisions,
  expandedPendingSourceDocumentId,
  bindingPanelRef,
  bindingPanelHighlightNonce = 0,
  mutationKind,
  savingSpeakerId,
  speakerDraftErrors,
  onSelectSource,
  onCreatePerson,
  onDraftDecisionChange,
  onCommitBindings,
  onSaveSpeakerDraft,
  onStartRoleEdit,
  onRequestDeleteSource,
  expandListsForServerRender = false,
  workspaceId = "server-render"
}: RoleRegistryContentProps): ReactNode {
  const { t } = useTranslation("roles");
  if (state.status === "loading") {
    return (
      <Box sx={{ ...glassPanelSx, mt: 3, maxWidth: 520 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <CircularProgress size={20} />
          <Typography>{t("registry.loading")}</Typography>
        </Stack>
      </Box>
    );
  }

  if (state.status === "error") {
    return (
      <Alert severity="error">
        <Typography component="p" sx={{ fontWeight: 800 }}>
          {state.errorCode}
        </Typography>
        <Typography component="p">{state.message}</Typography>
      </Alert>
    );
  }

  return (
    <RoleRegistryReadyContent
      expandListsForServerRender={expandListsForServerRender}
      bindingPanelHighlightNonce={bindingPanelHighlightNonce}
      bindingPanelRef={bindingPanelRef}
      draftDecisions={draftDecisions}
      expandedPendingSourceDocumentId={expandedPendingSourceDocumentId}
      mutationKind={mutationKind}
      onCommitBindings={onCommitBindings}
      onCreatePerson={onCreatePerson}
      onDraftDecisionChange={onDraftDecisionChange}
      onRequestDeleteSource={onRequestDeleteSource}
      onSaveSpeakerDraft={onSaveSpeakerDraft}
      onSelectSource={onSelectSource}
      onStartRoleEdit={onStartRoleEdit}
      savingSpeakerId={savingSpeakerId}
      speakerDraftErrors={speakerDraftErrors}
      state={state}
      workspaceId={workspaceId}
    />
  );
}

// Renders source selection, target/context people, and speaker decision controls.
function RoleRegistryReadyContent({
  state,
  draftDecisions,
  expandedPendingSourceDocumentId,
  bindingPanelRef,
  bindingPanelHighlightNonce = 0,
  mutationKind,
  savingSpeakerId,
  speakerDraftErrors,
  onSelectSource,
  onCreatePerson,
  onDraftDecisionChange,
  onCommitBindings,
  onSaveSpeakerDraft,
  onStartRoleEdit,
  onRequestDeleteSource,
  expandListsForServerRender = false,
  workspaceId
}: {
  expandListsForServerRender?: boolean;
  expandedPendingSourceDocumentId?: string | undefined;
  bindingPanelRef?: RefObject<HTMLDivElement | null> | undefined;
  bindingPanelHighlightNonce?: number | undefined;
  state: RoleBindingReadyState;
  draftDecisions: SpeakerDraftDecisionMap;
  mutationKind: RoleRegistryMutationKind;
  savingSpeakerId?: string | undefined;
  speakerDraftErrors: SpeakerDraftErrorMap;
  onSelectSource(sourceDocumentId: string): void;
  onCreatePerson?: (() => void) | undefined;
  onDraftDecisionChange(sourceSpeakerId: string, decision: SpeakerDraftDecision): void;
  onCommitBindings(): void;
  onSaveSpeakerDraft(sourceSpeakerId: string): void;
  onStartRoleEdit(role: WorkspaceRole): void;
  onRequestDeleteSource(source: SourceBindingSummary): void;
  workspaceId: string;
}): ReactNode {
  const sources = useMemo(() => splitSourcesByBindingStatus(state.sources), [state.sources]);
  const targetRoles = useMemo(() => rolesByProfileClass(state.roles, "target"), [state.roles]);
  const contextRoles = useMemo(() => rolesByProfileClass(state.roles, "context"), [state.roles]);
  const activeSource = state.sources.find((source) => source.sourceDocumentId === state.selectedSourceDocumentId);
  const savedSpeakerCount = countSavedDrafts(state.sourceSpeakers, draftDecisions, state.bindingDrafts);
  const commitEnabled =
    activeSource?.bindingStatus === "pending" && canCommitSavedDrafts(state.sourceSpeakers, draftDecisions, state.bindingDrafts);

  return (
    <Stack spacing={2.25} sx={{ height: { xs: "auto", lg: "100%" }, minHeight: 0, overflow: { xs: "visible", lg: "hidden" } }}>
      <Box sx={{ flexShrink: 0 }}>
        <RolePeopleSection onCreatePerson={onCreatePerson} onStartRoleEdit={onStartRoleEdit} roles={state.roles} workspaceId={workspaceId} />
      </Box>
      <Box
        data-container-query-min-width="1040"
        data-testid="roles-workspace-layout"
        sx={{
          display: "grid",
          flex: { lg: 1 },
          gap: 2.25,
          gridTemplateColumns: "minmax(0, 1fr)",
          minHeight: 0,
          overflowY: { lg: "auto" },
          "@container (min-width: 1040px)": {
            gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)",
            height: "100%",
            overflowY: "hidden"
          }
        }}
      >
        <Box sx={{ minHeight: 0, "@container (min-width: 1040px)": { height: "100%" } }}>
          <SpeakerBindingPanel
            activeSource={activeSource}
            bindingPanelRef={bindingPanelRef}
            highlightNonce={bindingPanelHighlightNonce}
            commitEnabled={commitEnabled}
            contextRoles={contextRoles}
            savedSpeakerCount={savedSpeakerCount}
            draftDecisions={draftDecisions}
            bindingDrafts={state.bindingDrafts}
            isCommitting={mutationKind === "committing"}
            onCommitBindings={onCommitBindings}
            onDraftDecisionChange={onDraftDecisionChange}
            onSaveSpeakerDraft={onSaveSpeakerDraft}
            savingSpeakerId={savingSpeakerId}
            speakerDraftErrors={speakerDraftErrors}
            sourceSpeakers={state.sourceSpeakers}
            targetRoles={targetRoles}
            totalSpeakerCount={state.sourceSpeakers.length}
            bindings={state.bindings}
          />
        </Box>
        <Box sx={{ minHeight: 0, "@container (min-width: 1040px)": { height: "100%" } }}>
          <SourceLists
            expandListsForServerRender={expandListsForServerRender}
            expandedSourceDocumentId={expandedPendingSourceDocumentId}
            onRequestDeleteSource={onRequestDeleteSource}
            onSelectSource={onSelectSource}
            pendingSources={sources.pendingSources}
            processedSources={sources.processedSources}
            selectedSourceDocumentId={state.selectedSourceDocumentId}
          />
        </Box>
      </Box>
    </Stack>
  );
}

// Renders target and context people in the workspace role registry with a create-person entry point.
function RolePeopleSection({
  roles,
  onCreatePerson,
  onStartRoleEdit,
  workspaceId
}: {
  roles: WorkspaceRole[];
  onCreatePerson?: (() => void) | undefined;
  onStartRoleEdit(role: WorkspaceRole): void;
  workspaceId: string;
}): ReactNode {
  const { t } = useTranslation("roles");
  const targetRoles = rolesByProfileClass(roles, "target");
  const contextRoles = rolesByProfileClass(roles, "context");
  const collapseKey = collapsiblePanelStorageKey("roles", workspaceId, "people-overview");
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    const stored = readCollapsiblePanelExpanded(collapseKey);
    if (stored !== undefined) {
      setExpanded(stored);
    }
  }, [collapseKey]);

  function togglePeopleOverview(): void {
    setExpanded((previous) => {
      const next = !previous;
      writeCollapsiblePanelExpanded(collapseKey, next);
      return next;
    });
  }

  return (
    <CollapsiblePanel
      actions={
        onCreatePerson === undefined ? undefined : (
          <Button data-testid="create-person-button" onClick={onCreatePerson} size="small" variant="contained">
            {t("createPerson.title")}
          </Button>
        )
      }
      bodySx={{ pt: 1.5 }}
      contentId="roles-people-overview-content"
      expanded={expanded}
      onToggle={togglePeopleOverview}
      shellSx={{ borderColor: "rgba(168, 85, 247, 0.28)" }}
      summary={
        <Typography component="span" sx={{ color: "text.secondary", fontSize: "0.78rem" }}>
          {t("people.summary", { contextCount: contextRoles.length, target: targetRoles.length })}
        </Typography>
      }
      title={t("people.title")}
      titleSx={panelEyebrowSx}
      titleTestId="roles-people-overview-title"
    >
      <Grid container spacing={2.25}>
        <Grid size={{ xs: 12, md: 6 }}>
          <RoleClassPanel embedded onStartRoleEdit={onStartRoleEdit} profileClass="target" roles={targetRoles} title={t("people.targetPeople")} />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <RoleClassPanel embedded onStartRoleEdit={onStartRoleEdit} profileClass="context" roles={contextRoles} title={t("people.contextPeople")} />
        </Grid>
      </Grid>
    </CollapsiblePanel>
  );
}

// Renders one role-class list for target or context registry people.
function RoleClassPanel({
  title,
  profileClass,
  roles,
  onStartRoleEdit,
  embedded = false
}: {
  embedded?: boolean;
  title: string;
  profileClass: WorkspaceRole["profileClass"];
  roles: WorkspaceRole[];
  onStartRoleEdit(role: WorkspaceRole): void;
}): ReactNode {
  const { t } = useTranslation("roles");
  return (
    <Box
      sx={{
        ...(embedded ? { background: "transparent", border: 0, borderRadius: 0, boxShadow: "none", p: 0 } : glassPanelSx),
        borderColor: embedded ? "transparent" : roleClassBorder(profileClass),
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0
      }}
    >
      <Stack spacing={1.5} sx={{ minHeight: 0 }}>
        <Box sx={{ alignItems: "center", display: "flex", gap: 1.5, justifyContent: "space-between" }}>
          <Typography component="h2" data-testid={`role-class-panel-title-${profileClass}`} sx={panelEyebrowSx}>
            {title}
          </Typography>
          <Chip label={roles.length} size="small" sx={{ bgcolor: "rgba(255, 255, 255, 0.08)", color: "text.secondary", fontWeight: 800 }} />
        </Box>
        {roles.length === 0 ? (
          <Typography sx={{ color: "text.secondary" }}>{t("people.noPeople", { profileClass })}</Typography>
        ) : (
          <BoundedScrollPane
            dataTestId={`role-class-list-${profileClass}`}
            maxHeight={{ xs: 300, lg: "clamp(200px, 32vh, 300px)" }}
          >
            <Stack spacing={1.25}>
              {roles.map((role) => (
                <RoleListItem key={role.id} onStartRoleEdit={onStartRoleEdit} role={role} />
              ))}
            </Stack>
          </BoundedScrollPane>
        )}
      </Stack>
    </Box>
  );
}

// Renders the target/context role-class marker used across the registry.
export function RoleClassChip({ profileClass }: { profileClass: WorkspaceRole["profileClass"] }): ReactNode {
  return (
    <Chip
      data-testid={`role-class-chip-${profileClass}`}
      label={profileClass}
      size="small"
      sx={{
        bgcolor: profileClass === "target" ? "rgba(139, 92, 246, 0.16)" : "rgba(245, 158, 11, 0.16)",
        color: profileClass === "target" ? "#d8b4fe" : "#fcd34d",
        fontWeight: 900,
        width: "fit-content"
      }}
    />
  );
}

// Renders one target or context role row with editable user-owned fields.
function RoleListItem({ role, onStartRoleEdit }: { role: WorkspaceRole; onStartRoleEdit(role: WorkspaceRole): void }): ReactNode {
  const { t } = useTranslation("roles");
  const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | null>(null);
  const isMenuOpen = menuAnchorEl !== null;

  // Opens the role card action menu without changing role draft state.
  function handleOpenRoleActions(event: MouseEvent<HTMLButtonElement>): void {
    setMenuAnchorEl(event.currentTarget);
  }

  // Closes the role card action menu.
  function handleCloseRoleActions(): void {
    setMenuAnchorEl(null);
  }

  // Starts the existing edit flow from the compact action menu.
  function handleEditRole(): void {
    handleCloseRoleActions();
    onStartRoleEdit(role);
  }

  return (
    <Box sx={{ background: "rgba(255, 255, 255, 0.03)", border: "1px solid rgba(255, 255, 255, 0.08)", borderRadius: 2.5, p: 1.55 }}>
      <Stack spacing={1}>
        <Box sx={{ alignItems: "flex-start", display: "flex", gap: 1, justifyContent: "space-between" }}>
          <Box sx={{ alignItems: "flex-start", display: "flex", gap: 1, minWidth: 0 }}>
            <Avatar sx={{ bgcolor: role.profileClass === "target" ? "rgba(139, 92, 246, 0.24)" : "rgba(245, 158, 11, 0.20)", color: "#f5f7fb", fontSize: "0.76rem", fontWeight: 900, height: 34, width: 34 }}>
              {initialsFromName(role.displayName)}
            </Avatar>
            <Stack spacing={0.55} sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 900, wordBreak: "break-word" }}>{role.displayName}</Typography>
              <Typography sx={{ color: "text.secondary", fontSize: "0.82rem", lineHeight: 1.5, overflowWrap: "anywhere" }}>
                {role.note.length === 0 ? t("card.noNote") : role.note}
              </Typography>
            </Stack>
          </Box>
          <IconButton
            aria-controls={isMenuOpen ? `role-actions-${role.id}` : undefined}
            aria-expanded={isMenuOpen ? "true" : undefined}
            aria-haspopup="menu"
            aria-label={t("card.roleActions")}
            onClick={handleOpenRoleActions}
            size="small"
            sx={{ color: "text.secondary", flexShrink: 0 }}
          >
            <MoreVertIcon fontSize="small" />
          </IconButton>
          <Menu
            anchorEl={menuAnchorEl}
            id={`role-actions-${role.id}`}
            onClose={handleCloseRoleActions}
            open={isMenuOpen}
            slotProps={{
              paper: {
                sx: {
                  bgcolor: "rgba(12, 16, 32, 0.96)",
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                  borderRadius: 2,
                  boxShadow: "0 18px 42px rgba(0, 0, 0, 0.45)"
                }
              }
            }}
          >
            <MuiMenuItem onClick={handleEditRole} sx={{ fontWeight: 800 }}>
              <EditOutlinedIcon fontSize="small" sx={{ mr: 1.2 }} />
              {t("card.edit")}
            </MuiMenuItem>
          </Menu>
        </Box>
      </Stack>
    </Box>
  );
}

// Renders pending and processed source lists.
function SourceLists({
  pendingSources,
  processedSources,
  selectedSourceDocumentId,
  expandedSourceDocumentId,
  onSelectSource,
  onRequestDeleteSource,
  expandListsForServerRender = false
}: {
  expandListsForServerRender?: boolean;
  expandedSourceDocumentId?: string | undefined;
  pendingSources: SourceBindingSummary[];
  processedSources: SourceBindingSummary[];
  selectedSourceDocumentId: string | undefined;
  onSelectSource(sourceDocumentId: string): void;
  onRequestDeleteSource(source: SourceBindingSummary): void;
}): ReactNode {
  const { t } = useTranslation("roles");
  const newestProcessedSource = [...processedSources].sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];

  return (
    <Stack spacing={1.5} sx={{ height: "100%", minHeight: 0, overflowY: "auto", pr: 0.5 }}>
      <Box sx={{ ...glassPanelSx, borderColor: "rgba(245, 158, 11, 0.28)", p: 1.5 }}>
        <Stack spacing={1.4}>
          <Box sx={{ alignItems: "center", display: "flex", gap: 1, justifyContent: "space-between" }}>
            <Typography component="h2" data-testid="pending-sources-title" sx={panelEyebrowSx}>
              {t("sourceQueue.pendingTitle")}
            </Typography>
            <Chip label={pendingSources.length} size="small" sx={{ bgcolor: "rgba(245, 158, 11, 0.16)", color: "#fcd34d" }} />
          </Box>
          {pendingSources.length === 0 ? (
            <Typography sx={{ color: "text.secondary" }}>{t("sourceQueue.noPending")}</Typography>
          ) : (
            <BoundedScrollPane dataTestId="pending-sources-list" gateAtLg maxHeight="clamp(160px, 24vh, 280px)">
              <Stack spacing={0.75}>
                {pendingSources.map((source) => (
                  <SourceListItem
                    key={source.sourceDocumentId}
                    expanded={source.sourceDocumentId === expandedSourceDocumentId}
                    onRequestDeleteSource={onRequestDeleteSource}
                    onSelectSource={onSelectSource}
                    selected={source.sourceDocumentId === selectedSourceDocumentId}
                    source={source}
                  />
                ))}
              </Stack>
            </BoundedScrollPane>
          )}
        </Stack>
      </Box>

      <Box sx={{ ...glassPanelSx, borderColor: "rgba(45, 212, 191, 0.24)", p: 1.5 }}>
        <Stack spacing={1.4}>
          <Box sx={{ alignItems: "center", display: "flex", gap: 1, justifyContent: "space-between" }}>
            <Typography component="h2" data-testid="processed-sources-title" sx={panelEyebrowSx}>
              {t("sourceQueue.processedTitle")}
            </Typography>
            <Chip label={processedSources.length} size="small" sx={{ bgcolor: "rgba(45, 212, 191, 0.14)", color: "#5eead4" }} />
          </Box>
          {newestProcessedSource === undefined ? (
            <Typography sx={{ color: "text.secondary" }}>{t("sourceQueue.noProcessed")}</Typography>
          ) : (
            <ExpandableListSection
              count={processedSources.length}
              dialogTitle={t("sourceQueue.allProcessed")}
              disablePortalForServerRender={expandListsForServerRender}
              initialExpanded={expandListsForServerRender}
              latest={
                <ProcessedSourcePanel
                  onSelectSource={onSelectSource}
                  selected={newestProcessedSource.sourceDocumentId === selectedSourceDocumentId}
                  source={newestProcessedSource}
                />
              }
            >
              <Stack spacing={1.4}>
                {processedSources.map((source) => (
                  <ProcessedSourcePanel
                    key={source.sourceDocumentId}
                    onSelectSource={onSelectSource}
                    selected={source.sourceDocumentId === selectedSourceDocumentId}
                    source={source}
                  />
                ))}
              </Stack>
            </ExpandableListSection>
          )}
        </Stack>
      </Box>
    </Stack>
  );
}

// Renders one pending imported source summary with binding progress and optional delete action.
export function SourceListItem({
  source,
  selected,
  expanded,
  onSelectSource,
  onRequestDeleteSource
}: {
  source: SourceBindingSummary;
  selected: boolean;
  expanded: boolean;
  onSelectSource(sourceDocumentId: string): void;
  onRequestDeleteSource?: (source: SourceBindingSummary) => void;
}): ReactNode {
  const { t } = useTranslation("roles");
  const progress = source.speakerCount === 0 ? 0 : (source.confirmedBindingCount / source.speakerCount) * 100;
  const sourceLabel = source.filename ?? t("sourceQueue.untitledSource");

  return (
    <Box
      data-testid={`source-list-item-${source.sourceDocumentId}`}
      sx={{
        background: selected ? "rgba(251, 191, 36, 0.10)" : "rgba(255, 255, 255, 0.03)",
        border: "1px solid",
        borderColor: selected ? "rgba(251, 191, 36, 0.50)" : "rgba(255, 255, 255, 0.08)",
        borderRadius: 2.25,
        overflow: "hidden",
        p: expanded ? 1.25 : 0
      }}
    >
      {expanded ? (
        <Stack spacing={1}>
          <Box sx={{ alignItems: "flex-start", display: "flex", gap: 1, justifyContent: "space-between" }}>
            <Stack spacing={0.5} sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{sourceLabel}</Typography>
              <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
                {t("sourceQueue.imported", { date: source.createdAt })}
              </Typography>
            </Stack>
            <Chip label={source.bindingStatus} size="small" sx={source.bindingStatus === "processed" ? successChipSx : warningChipSx} />
          </Box>
          <LinearProgress value={progress} variant="determinate" />
          <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            <Chip label={source.parseStatus} size="small" />
            <Chip label={t("sourceQueue.bound", { bound: source.confirmedBindingCount, total: source.speakerCount })} size="small" />
            <Chip label={t("sourceQueue.messages", { count: source.canonicalMessageCount })} size="small" />
          </Box>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            <Button onClick={() => onSelectSource(source.sourceDocumentId)} size="small" variant={selected ? "contained" : "outlined"}>
              {t("sourceQueue.selectSource")}
            </Button>
            {source.bindingStatus === "pending" && source.canDelete && onRequestDeleteSource !== undefined ? (
              <Button
                color="error"
                onClick={() => onRequestDeleteSource(source)}
                size="small"
                startIcon={<DeleteOutlineOutlinedIcon />}
                variant="outlined"
              >
                {t("sourceQueue.deletePendingSource")}
              </Button>
            ) : null}
          </Box>
        </Stack>
      ) : (
        <Box
          aria-expanded="false"
          component="button"
          onClick={() => onSelectSource(source.sourceDocumentId)}
          sx={compactSourceButtonSx}
          type="button"
        >
          <Typography noWrap sx={{ fontWeight: 900, minWidth: 0 }}>
            {sourceLabel}
          </Typography>
        </Box>
      )}
    </Box>
  );
}

// Renders one processed source as immutable source history.
export function ProcessedSourcePanel({
  source,
  selected,
  onSelectSource
}: {
  source: SourceBindingSummary;
  selected: boolean;
  onSelectSource(sourceDocumentId: string): void;
}): ReactNode {
  const { t } = useTranslation("roles");
  const progress = source.speakerCount === 0 ? 0 : (source.confirmedBindingCount / source.speakerCount) * 100;

  return (
    <Box
      data-testid={`processed-source-card-${source.sourceDocumentId}`}
      sx={{
        background: selected ? "rgba(45, 212, 191, 0.10)" : "rgba(255, 255, 255, 0.03)",
        border: "1px solid",
        borderColor: selected ? "rgba(45, 212, 191, 0.50)" : "rgba(255, 255, 255, 0.08)",
        borderRadius: 2.25,
        p: 1.25
      }}
    >
      <Stack spacing={1}>
        <Box sx={{ alignItems: "flex-start", display: "flex", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{source.filename ?? t("sourceQueue.untitledSource")}</Typography>
            <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
              {t("sourceQueue.imported", { date: source.createdAt })}
            </Typography>
          </Stack>
          <Chip label="processed" size="small" sx={successChipSx} />
        </Box>
        <LinearProgress value={progress} variant="determinate" />
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={source.parseStatus} size="small" />
          <Chip label={t("sourceQueue.bound", { bound: source.confirmedBindingCount, total: source.speakerCount })} size="small" />
          <Chip label={t("sourceQueue.messages", { count: source.canonicalMessageCount })} size="small" />
          <Chip label={t("sourceQueue.bindingLocked")} size="small" />
        </Box>
        <Button onClick={() => onSelectSource(source.sourceDocumentId)} size="small" variant={selected ? "contained" : "outlined"}>
          {selected ? t("sourceQueue.viewing") : t("sourceQueue.viewHistory")}
        </Button>
      </Stack>
    </Box>
  );
}

// Renders the active source speaker decision workflow.
function SpeakerBindingPanel({
  activeSource,
  bindingPanelRef,
  highlightNonce = 0,
  sourceSpeakers,
  bindings,
  bindingDrafts,
  draftDecisions,
  targetRoles,
  contextRoles,
  savedSpeakerCount,
  totalSpeakerCount,
  commitEnabled,
  isCommitting,
  savingSpeakerId,
  speakerDraftErrors,
  onDraftDecisionChange,
  onSaveSpeakerDraft,
  onCommitBindings
}: {
  activeSource: SourceBindingSummary | undefined;
  bindingPanelRef?: RefObject<HTMLDivElement | null> | undefined;
  highlightNonce?: number | undefined;
  sourceSpeakers: SourceSpeaker[];
  bindings: SpeakerRoleBinding[];
  bindingDrafts: SpeakerBindingDraft[];
  draftDecisions: SpeakerDraftDecisionMap;
  targetRoles: WorkspaceRole[];
  contextRoles: WorkspaceRole[];
  savedSpeakerCount: number;
  totalSpeakerCount: number;
  commitEnabled: boolean;
  isCommitting: boolean;
  savingSpeakerId?: string | undefined;
  speakerDraftErrors: SpeakerDraftErrorMap;
  onDraftDecisionChange(sourceSpeakerId: string, decision: SpeakerDraftDecision): void;
  onSaveSpeakerDraft(sourceSpeakerId: string): void;
  onCommitBindings(): void;
}): ReactNode {
  const { t } = useTranslation("roles");
  // Flash the panel once whenever a source is (re)selected so the click has visible feedback (fix 087).
  // Uses the Web Animations API so the pulse restarts on every nonce bump and leaves no residual style.
  useEffect(() => {
    if (highlightNonce === 0) {
      return;
    }
    const node = bindingPanelRef?.current ?? null;
    if (node === null || typeof node.animate !== "function") {
      return;
    }
    node.animate(
      [
        { boxShadow: "0 0 0 0 rgba(139, 92, 246, 0)" },
        { boxShadow: "0 0 0 3px rgba(139, 92, 246, 0.55)" },
        { boxShadow: "0 0 0 0 rgba(139, 92, 246, 0)" }
      ],
      { duration: 1100, easing: "ease-out" }
    );
  }, [highlightNonce, bindingPanelRef]);

  if (activeSource === undefined) {
    return (
      <Box ref={bindingPanelRef} sx={{ ...glassPanelSx, borderColor: "rgba(139, 92, 246, 0.26)", height: "100%" }}>
        <Typography component="h2" data-testid="speaker-binding-panel-title" sx={panelEyebrowSx}>
          {t("binding.title")}
        </Typography>
        <Typography sx={{ color: "text.secondary", mt: 1.2 }}>{t("binding.selectPrompt")}</Typography>
      </Box>
    );
  }

  if (activeSource.bindingStatus === "processed") {
    return (
      <Box ref={bindingPanelRef} sx={{ ...glassPanelSx, borderColor: "rgba(45, 212, 191, 0.24)", display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
        <Stack spacing={1.5} sx={{ height: "100%", minHeight: 0 }}>
          <Typography component="h2" data-testid="speaker-binding-panel-title" sx={panelEyebrowSx}>
            {t("binding.locked")}
          </Typography>
          <Typography component="h3" variant="h3">
            {activeSource.filename ?? t("sourceQueue.untitledSource")}
          </Typography>
          <Chip label={t("binding.speakersProcessed", { done: activeSource.confirmedBindingCount, total: activeSource.speakerCount })} size="small" sx={{ ...successChipSx, width: "fit-content" }} />
          <Typography sx={{ color: "text.secondary" }}>{t("binding.processedNote")}</Typography>
          <BindingHistoryList
            bindings={bindings}
            roles={targetRoles.concat(contextRoles)}
            sourceSpeakers={sourceSpeakers}
          />
        </Stack>
      </Box>
    );
  }

  return (
    <Box ref={bindingPanelRef} sx={{ ...glassPanelSx, borderColor: "rgba(139, 92, 246, 0.30)", display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <Stack spacing={1.5} sx={{ height: "100%", minHeight: 0 }}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.5}>
            <Typography component="h2" data-testid="speaker-binding-panel-title" sx={panelEyebrowSx}>
              {t("binding.title")}
            </Typography>
            <Typography component="h3" variant="h3">
              {activeSource.filename ?? activeSource.sourceDocumentId}
            </Typography>
          </Stack>
          <Chip label={t("binding.speakersSaved", { saved: savedSpeakerCount, total: totalSpeakerCount })} size="small" sx={warningChipSx} />
        </Box>

        <Box sx={{ background: "rgba(139, 92, 246, 0.08)", border: "1px solid rgba(139, 92, 246, 0.25)", borderRadius: 2.5, color: "#e0d4fc", p: 1.5 }}>
          <Typography component="p">{t("binding.legendTarget")}</Typography>
          <Typography component="p">{t("binding.legendContext")}</Typography>
          <Typography component="p">{t("binding.legendOther")}</Typography>
          <Typography component="p">{t("binding.legendSave")}</Typography>
        </Box>

        {sourceSpeakers.length === 0 ? (
          <Typography sx={{ color: "text.secondary" }}>{t("binding.noSpeakers")}</Typography>
        ) : (
          <Box data-testid="speaker-binding-decision-list" sx={{ flex: 1, maxHeight: { xs: 420, lg: "none" }, minHeight: 0, overflowY: "auto", pr: 0.5 }}>
            <Stack spacing={1.2}>
              {sourceSpeakers.map((sourceSpeaker) => (
                <BindingDecisionControl
                  key={sourceSpeaker.id}
                  binding={findConfirmedBinding(bindings, sourceSpeaker.id)}
                  contextRoles={contextRoles}
                  decision={draftDecisions[sourceSpeaker.id]}
                  draftError={speakerDraftErrors[sourceSpeaker.id]}
                  draftPersonOptions={buildDraftPersonOptions(sourceSpeakers, bindingDrafts, sourceSpeaker.id)}
                  isSaving={savingSpeakerId === sourceSpeaker.id}
                  onDecisionChange={(decision) => onDraftDecisionChange(sourceSpeaker.id, decision)}
                  onSaveDraft={() => onSaveSpeakerDraft(sourceSpeaker.id)}
                  registeredNameError={duplicateDisplayNameError(sourceSpeaker.id, draftDecisions[sourceSpeaker.id], targetRoles.concat(contextRoles), draftDecisions, t)}
                  serverDraft={bindingDrafts.find((draft) => draft.sourceSpeakerId === sourceSpeaker.id)}
                  sourceSpeaker={sourceSpeaker}
                  targetRoles={targetRoles}
                />
              ))}
            </Stack>
          </Box>
        )}

        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Typography sx={{ color: "text.secondary" }}>
            {t("binding.speakersSaved", { saved: savedSpeakerCount, total: totalSpeakerCount })}
          </Typography>
          <Button disabled={!commitEnabled || isCommitting} onClick={onCommitBindings} variant="contained">
            {isCommitting ? t("binding.committing") : t("binding.commit")}
          </Button>
        </Box>
      </Stack>
    </Box>
  );
}

// Renders the read-only committed binding history for a processed source.
export function BindingHistoryList({
  sourceSpeakers,
  bindings,
  roles
}: {
  sourceSpeakers: SourceSpeaker[];
  bindings: SpeakerRoleBinding[];
  roles: WorkspaceRole[];
}): ReactNode {
  const { t } = useTranslation("roles");
  if (sourceSpeakers.length === 0) {
    return <Typography sx={{ color: "text.secondary" }}>{t("binding.history.noSpeakers")}</Typography>;
  }

  return (
    <Box data-testid="binding-history-list" sx={{ flex: 1, maxHeight: { xs: 420, lg: "none" }, minHeight: 0, overflowY: "auto", pr: 0.5 }}>
      <Stack spacing={1}>
        {sourceSpeakers.map((sourceSpeaker) => {
          const binding = findConfirmedBinding(bindings, sourceSpeaker.id);
          const boundRole = binding?.workspaceRoleId === undefined ? undefined : roles.find((role) => role.id === binding.workspaceRoleId);

          return (
            <Box
              data-testid={`binding-history-row-${sourceSpeaker.id}`}
              key={sourceSpeaker.id}
              sx={{ background: "rgba(255, 255, 255, 0.03)", border: "1px solid rgba(255, 255, 255, 0.08)", borderRadius: 2.25, p: 1.25 }}
            >
              <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
                <Stack spacing={0.25} sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 900 }}>{sourceSpeaker.sourceSpeakerLabel}</Typography>
                  <Typography sx={{ color: "text.secondary", fontSize: "0.82rem" }}>{t("binding.history.messages", { count: sourceSpeaker.messageCount })}</Typography>
                </Stack>
                <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  {binding === undefined ? (
                    <Chip label={t("binding.history.noConfirmedBinding")} size="small" sx={warningChipSx} />
                  ) : binding.action === "other" ? (
                    <Chip label={t("binding.history.otherExcluded")} size="small" sx={{ bgcolor: "rgba(148, 163, 184, 0.12)", color: "#cbd5e1" }} />
                  ) : boundRole === undefined ? (
                    <Chip label={t("binding.history.personRemoved")} size="small" sx={warningChipSx} />
                  ) : (
                    <>
                      <Typography sx={{ fontWeight: 800 }}>{boundRole.displayName}</Typography>
                      <Chip label={boundRole.profileClass} size="small" sx={boundRole.profileClass === "target" ? successChipSx : warningChipSx} />
                    </>
                  )}
                </Stack>
              </Box>
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}

// Renders one source speaker as a collapsed accordion that expands into draft decision controls.
export function BindingDecisionControl({
  sourceSpeaker,
  binding,
  decision,
  serverDraft,
  draftError,
  draftPersonOptions,
  isSaving,
  registeredNameError,
  targetRoles,
  contextRoles,
  onDecisionChange,
  onSaveDraft
}: {
  sourceSpeaker: SourceSpeaker;
  binding: SpeakerRoleBinding | undefined;
  decision: SpeakerDraftDecision | undefined;
  serverDraft: SpeakerBindingDraft | undefined;
  draftError: RoleBindingApiErrorState | undefined;
  draftPersonOptions: DraftPersonOption[];
  isSaving: boolean;
  registeredNameError: string | undefined;
  targetRoles: WorkspaceRole[];
  contextRoles: WorkspaceRole[];
  onDecisionChange(decision: SpeakerDraftDecision): void;
  onSaveDraft(): void;
}): ReactNode {
  const { t } = useTranslation("roles");
  const decisionOptions = buildDecisionOptions(t);
  const draftStatus = speakerDraftStatus(decision, serverDraft);
  const targetDraftPersons = draftPersonOptions.filter((option) => option.profileClass === "target");
  const contextDraftPersons = draftPersonOptions.filter((option) => option.profileClass === "context");
  const originOption =
    decision?.kind === "bind_draft_person"
      ? draftPersonOptions.find((option) => option.originSourceSpeakerId === decision.originSourceSpeakerId)
      : undefined;
  const draftOriginInvalid = decision?.kind === "bind_draft_person" && originOption === undefined;
  // bind_draft_person has no button of its own: it highlights Existing target/context by its origin's class.
  const selectedButtonKind =
    decision?.kind === "bind_draft_person"
      ? originOption === undefined
        ? ""
        : originOption.profileClass === "target"
          ? "bind_existing_target"
          : "bind_existing_context"
      : (decision?.kind ?? "");
  const canSaveDraft =
    isDraftDecisionValid(decision) && registeredNameError === undefined && !draftOriginInvalid && draftStatus !== "saved";

  return (
    <Accordion data-testid={`binding-decision-control-${sourceSpeaker.id}`} disableGutters sx={speakerAccordionSx}>
      <AccordionSummary
        aria-controls={`binding-decision-${sourceSpeaker.id}-content`}
        expandIcon={<ExpandMoreIcon sx={{ color: "#c4b5fd" }} />}
        id={`binding-decision-${sourceSpeaker.id}-header`}
        sx={{ minHeight: 52, px: 1.55, "& .MuiAccordionSummary-content": { my: 0.75 } }}
      >
        <Box sx={{ alignItems: "center", display: "flex", flex: 1, flexWrap: "wrap", gap: 1, justifyContent: "space-between", minWidth: 0, pr: 1 }}>
          <Stack spacing={0.25} sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 900 }}>{sourceSpeaker.sourceSpeakerLabel}</Typography>
            <Typography sx={{ color: "text.secondary", fontSize: "0.82rem" }}>{t("decision.messages", { count: sourceSpeaker.messageCount })}</Typography>
          </Stack>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Chip label={bindingStatusLabel(binding, t)} size="small" sx={binding === undefined ? warningChipSx : successChipSx} />
            <SpeakerDraftStatusChip status={draftStatus} />
          </Stack>
        </Box>
      </AccordionSummary>
      <AccordionDetails sx={{ borderTop: "1px solid rgba(255, 255, 255, 0.08)", px: 1.55, py: 1.5 }}>
        <Stack spacing={1.5}>
          <Box sx={{ display: "grid", gap: 0.75, gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))" }}>
            {decisionOptions.map((option) => {
              const disabled =
                (option.kind === "bind_existing_target" && targetRoles.length === 0 && targetDraftPersons.length === 0) ||
                (option.kind === "bind_existing_context" && contextRoles.length === 0 && contextDraftPersons.length === 0);

              return (
                <DecisionOptionButton
                  disabled={disabled}
                  key={option.kind}
                  label={option.label}
                  onClick={() => {
                    if (selectedButtonKind === option.kind) {
                      return;
                    }
                    onDecisionChange(nextDraftDecision(decision, option.kind, sourceSpeaker));
                  }}
                  selected={selectedButtonKind === option.kind}
                />
              );
            })}
          </Box>

          {selectedButtonKind === "bind_existing_target" ? (
            <KnownPersonSelect
              draftPersons={targetDraftPersons}
              label={t("decision.existingTargetPerson")}
              onSelect={(encoded) => onDecisionChange(knownPersonDecision("target", encoded))}
              roles={targetRoles}
              selectId={`known-person-${sourceSpeaker.id}-target`}
              value={knownPersonValue(decision, targetDraftPersons)}
            />
          ) : null}

          {selectedButtonKind === "bind_existing_context" ? (
            <KnownPersonSelect
              draftPersons={contextDraftPersons}
              label={t("decision.existingContextPerson")}
              onSelect={(encoded) => onDecisionChange(knownPersonDecision("context", encoded))}
              roles={contextRoles}
              selectId={`known-person-${sourceSpeaker.id}-context`}
              value={knownPersonValue(decision, contextDraftPersons)}
            />
          ) : null}

          {decision?.kind === "create_new_target" ? (
            <NewRoleFields
              decision={decision}
              onChange={(nextDecision) => onDecisionChange(nextDecision)}
              profileClass="target"
              registeredNameError={registeredNameError}
            />
          ) : null}

          {decision?.kind === "create_new_context" ? (
            <NewRoleFields
              decision={decision}
              onChange={(nextDecision) => onDecisionChange(nextDecision)}
              profileClass="context"
              registeredNameError={registeredNameError}
            />
          ) : null}

          {draftOriginInvalid ? (
            <Typography sx={{ color: "#fca5a5", fontSize: "0.8rem" }}>
              {t("decision.draftUnavailable")}
            </Typography>
          ) : null}

          {draftError === undefined ? null : (
            <Alert severity="error" sx={{ bgcolor: "transparent", border: "1px solid rgba(248, 113, 113, 0.34)", borderRadius: 2 }}>
              <Typography component="p" sx={{ fontWeight: 800 }}>
                {draftError.errorCode}
              </Typography>
              <Typography component="p">{draftError.message}</Typography>
            </Alert>
          )}

          <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
            <Button
              data-testid={`save-binding-draft-${sourceSpeaker.id}`}
              disabled={!canSaveDraft || isSaving}
              onClick={onSaveDraft}
              size="small"
              variant="outlined"
            >
              {isSaving ? t("decision.saving") : t("decision.save")}
            </Button>
          </Box>
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}

// Renders the per-speaker saved/unsaved draft state chip.
function SpeakerDraftStatusChip({ status }: { status: SpeakerDraftStatus }): ReactNode {
  const { t } = useTranslation("roles");
  if (status === "saved") {
    return <Chip label={t("decision.draftSaved")} size="small" sx={successChipSx} />;
  }
  if (status === "unsaved") {
    return <Chip label={t("decision.unsavedChanges")} size="small" sx={warningChipSx} />;
  }

  return <Chip label={t("decision.notSaved")} size="small" sx={{ bgcolor: "rgba(148, 163, 184, 0.12)", color: "#cbd5e1" }} />;
}

// Maps one merged known-person selection back into a local draft decision.
export function knownPersonDecision(profileClass: WorkspaceRole["profileClass"], encoded: string): SpeakerDraftDecision {
  if (encoded.startsWith("draft:")) {
    return { kind: "bind_draft_person", originSourceSpeakerId: encoded.slice("draft:".length) };
  }
  const kind = profileClass === "target" ? "bind_existing_target" : "bind_existing_context";

  return { kind, roleId: encoded.startsWith("role:") ? encoded.slice("role:".length) : "" };
}

// Encodes the current decision as the merged known-person select value.
export function knownPersonValue(decision: SpeakerDraftDecision | undefined, draftPersons: readonly DraftPersonOption[]): string {
  if (decision === undefined) {
    return "";
  }
  if (decision.kind === "bind_existing_target" || decision.kind === "bind_existing_context") {
    return decision.roleId.length === 0 ? "" : `role:${decision.roleId}`;
  }
  if (decision.kind === "bind_draft_person") {
    return draftPersons.some((option) => option.originSourceSpeakerId === decision.originSourceSpeakerId)
      ? `draft:${decision.originSourceSpeakerId}`
      : "";
  }

  return "";
}

// Renders one selectable speaker decision as a compact Observatory card.
function DecisionOptionButton({
  disabled,
  label,
  selected,
  onClick
}: {
  disabled: boolean;
  label: string;
  selected: boolean;
  onClick(): void;
}): ReactNode {
  return (
    <Button
      disabled={disabled}
      onClick={onClick}
      size="small"
      sx={{
        background: selected ? "rgba(139, 92, 246, 0.22)" : "rgba(255, 255, 255, 0.04)",
        border: "1px solid",
        borderColor: selected ? "rgba(139, 92, 246, 0.62)" : "rgba(255, 255, 255, 0.12)",
        color: selected ? "#e9d5ff" : "#c7cede",
        justifyContent: "center",
        minHeight: 34,
        textTransform: "none",
        "&:hover": {
          background: selected ? "rgba(139, 92, 246, 0.28)" : "rgba(255, 255, 255, 0.07)",
          borderColor: selected ? "rgba(139, 92, 246, 0.72)" : "rgba(255, 255, 255, 0.18)"
        }
      }}
      variant="outlined"
    >
      {label}
    </Button>
  );
}

// Renders one merged select of committed workspace people and same-source saved draft people.
function KnownPersonSelect({
  label,
  selectId,
  value,
  roles,
  draftPersons,
  onSelect
}: {
  label: string;
  selectId: string;
  value: string;
  roles: WorkspaceRole[];
  draftPersons: DraftPersonOption[];
  onSelect(encoded: string): void;
}): ReactNode {
  const { t } = useTranslation("roles");
  return (
    <FormControl fullWidth error={value.length === 0} size="small">
      <InputLabel id={`${selectId}-label`}>{label}</InputLabel>
      <Select label={label} labelId={`${selectId}-label`} onChange={(event) => onSelect(String(event.target.value))} value={value}>
        {roles.length === 0 ? null : <ListSubheader>{t("decision.workspacePeople")}</ListSubheader>}
        {roles.map((role) => (
          <MenuItem key={role.id} value={`role:${role.id}`}>
            {role.displayName}
          </MenuItem>
        ))}
        {draftPersons.length === 0 ? null : <ListSubheader>{t("decision.draftPeople")}</ListSubheader>}
        {draftPersons.map((option) => (
          <MenuItem key={option.originSourceSpeakerId} value={`draft:${option.originSourceSpeakerId}`}>
            {t("decision.draftPersonOption", { displayName: option.displayName, origin: option.originSpeakerLabel })}
          </MenuItem>
        ))}
      </Select>
      {value.length === 0 ? <FormHelperText>{t("decision.selectBeforeCommit")}</FormHelperText> : null}
    </FormControl>
  );
}

// Renders display fields for creating a new target or context role.
function NewRoleFields({
  decision,
  profileClass,
  registeredNameError,
  onChange
}: {
  decision: CreateNewDraftDecision;
  profileClass: "target" | "context";
  registeredNameError: string | undefined;
  onChange(decision: CreateNewDraftDecision): void;
}): ReactNode {
  const { t } = useTranslation("roles");
  const displayNameError = validateRoleDisplayName(decision.displayName) ?? registeredNameError;

  return (
    <Stack spacing={1}>
      <TextField
        error={displayNameError !== undefined}
        fullWidth
        helperText={displayNameError}
        label={t("decision.newDisplayName", { profileClass })}
        onChange={(event) => onChange({ ...decision, displayName: event.target.value })}
        size="small"
        value={decision.displayName}
      />
      <TextField
        fullWidth
        label={t("decision.newNote", { profileClass })}
        multiline
        onChange={(event) => onChange({ ...decision, note: event.target.value })}
        size="small"
        value={decision.note}
      />
    </Stack>
  );
}

// Renders the role display-field edit dialog.
function RoleEditDialog({
  draft,
  validationError,
  isSaving,
  onClose,
  onDisplayNameChange,
  onNoteChange,
  onSubmit
}: {
  draft: RoleEditDraft | undefined;
  validationError: string | undefined;
  isSaving: boolean;
  onClose(): void;
  onDisplayNameChange(displayName: string): void;
  onNoteChange(note: string): void;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
}): ReactNode {
  const { t } = useTranslation("roles");
  return (
    <Dialog fullWidth maxWidth="sm" onClose={onClose} open={draft !== undefined}>
      <Box component="form" onSubmit={onSubmit}>
        <DialogTitle>{t("dialog.editRole.title")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              error={validationError !== undefined}
              fullWidth
              helperText={validationError}
              label={t("dialog.editRole.displayName")}
              onChange={(event) => onDisplayNameChange(event.target.value)}
              value={draft?.displayName ?? ""}
            />
            <TextField
              fullWidth
              label={t("dialog.editRole.note")}
              multiline
              minRows={3}
              onChange={(event) => onNoteChange(event.target.value)}
              value={draft?.note ?? ""}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={isSaving} onClick={onClose}>
            {t("dialog.editRole.cancel")}
          </Button>
          <Button disabled={isSaving} type="submit" variant="contained">
            {isSaving ? t("dialog.editRole.saving") : t("dialog.editRole.save")}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

// Renders the pending source deletion confirmation dialog.
function DeleteSourceDialog({
  source,
  isDeleting,
  onClose,
  onConfirm
}: {
  source: SourceBindingSummary | undefined;
  isDeleting: boolean;
  onClose(): void;
  onConfirm(): void;
}): ReactNode {
  const { t } = useTranslation("roles");
  return (
    <Dialog fullWidth maxWidth="sm" onClose={onClose} open={source !== undefined}>
      <DialogTitle>{t("dialog.deleteSource.title")}</DialogTitle>
      <DialogContent>
        <Stack spacing={1}>
          <Typography>{source?.filename ?? source?.sourceDocumentId}</Typography>
          <Typography sx={{ color: "text.secondary" }}>
            {t("dialog.deleteSource.body")}
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={isDeleting} onClick={onClose}>
          {t("dialog.deleteSource.cancel")}
        </Button>
        <Button color="error" disabled={isDeleting} onClick={onConfirm} variant="contained">
          {isDeleting ? t("dialog.deleteSource.deleting") : t("dialog.deleteSource.confirm")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Scrolls the speaker binding panel into view so selecting a source always yields visible feedback, even when
// the selection is unchanged or the panel sits off-screen below the source lists on stacked mobile layouts (fix 087).
export function scrollBindingPanelIntoView(node: HTMLElement | null): void {
  node?.scrollIntoView({ behavior: "smooth", block: "start" });
}

// Splits source summaries into pending work and immutable source history.
export function splitSourcesByBindingStatus(sources: readonly SourceBindingSummary[]): SplitSourceBindingSummaries {
  return {
    pendingSources: sources.filter((source) => source.bindingStatus === "pending"),
    processedSources: sources.filter((source) => source.bindingStatus === "processed")
  };
}

export type SpeakerDraftStatus = "missing" | "saved" | "unsaved";

// Classifies one speaker's local decision against the saved server draft.
export function speakerDraftStatus(
  decision: SpeakerDraftDecision | undefined,
  serverDraft: SpeakerBindingDraft | undefined
): SpeakerDraftStatus {
  if (decision === undefined) {
    return "missing";
  }
  if (serverDraft === undefined) {
    return "unsaved";
  }

  return decisionsEqual(decision, decisionFromServerDraft(serverDraft)) ? "saved" : "unsaved";
}

// Counts speakers whose local decision matches a saved server draft.
export function countSavedDrafts(
  sourceSpeakers: readonly SourceSpeaker[],
  draftDecisions: SpeakerDraftDecisionMap,
  bindingDrafts: readonly SpeakerBindingDraft[]
): number {
  return sourceSpeakers.filter(
    (sourceSpeaker) =>
      speakerDraftStatus(
        draftDecisions[sourceSpeaker.id],
        bindingDrafts.find((draft) => draft.sourceSpeakerId === sourceSpeaker.id)
      ) === "saved"
  ).length;
}

// Returns true when every speaker has a saved server draft with no unsaved local edits.
export function canCommitSavedDrafts(
  sourceSpeakers: readonly SourceSpeaker[],
  draftDecisions: SpeakerDraftDecisionMap,
  bindingDrafts: readonly SpeakerBindingDraft[]
): boolean {
  return sourceSpeakers.length > 0 && countSavedDrafts(sourceSpeakers, draftDecisions, bindingDrafts) === sourceSpeakers.length;
}

// Compares two local draft decisions for saved/unsaved detection.
function decisionsEqual(left: SpeakerDraftDecision, right: SpeakerDraftDecision): boolean {
  if (left.kind !== right.kind) {
    return false;
  }
  if (left.kind === "bind_existing_target" || left.kind === "bind_existing_context") {
    return left.roleId === (right as Extract<SpeakerDraftDecision, { roleId: string }>).roleId;
  }
  if (left.kind === "create_new_target" || left.kind === "create_new_context") {
    const other = right as CreateNewDraftDecision;
    return left.displayName.trim() === other.displayName.trim() && left.note === other.note;
  }
  if (left.kind === "bind_draft_person") {
    return left.originSourceSpeakerId === (right as Extract<SpeakerDraftDecision, { originSourceSpeakerId: string }>).originSourceSpeakerId;
  }

  return true;
}

// Converts one saved server draft into the local editable decision shape.
export function decisionFromServerDraft(draft: SpeakerBindingDraft): SpeakerDraftDecision {
  if (draft.decision === "bind_existing_target" || draft.decision === "bind_existing_context") {
    return { kind: draft.decision, roleId: draft.roleId ?? "" };
  }
  if (draft.decision === "create_new_target" || draft.decision === "create_new_context") {
    return { kind: draft.decision, displayName: draft.displayName ?? "", note: draft.note };
  }
  if (draft.decision === "bind_draft_person") {
    return { kind: "bind_draft_person", originSourceSpeakerId: draft.originSourceSpeakerId ?? "" };
  }

  return { kind: "other" };
}

// Converts one valid local decision into the draft save request payload.
export function draftDecisionToSaveRequest(decision: SpeakerDraftDecision): SaveSpeakerBindingDraftRequest {
  if (decision.kind === "bind_existing_target" || decision.kind === "bind_existing_context") {
    return { decision: decision.kind, roleId: decision.roleId };
  }
  if (decision.kind === "create_new_target" || decision.kind === "create_new_context") {
    return {
      decision: decision.kind,
      displayName: decision.displayName.trim(),
      ...(decision.note.trim().length === 0 ? {} : { note: decision.note })
    };
  }
  if (decision.kind === "bind_draft_person") {
    return { decision: "bind_draft_person", originSourceSpeakerId: decision.originSourceSpeakerId };
  }

  return { decision: "other" };
}

// Lists saved create_new drafts from other speakers as bindable draft persons.
export function buildDraftPersonOptions(
  sourceSpeakers: readonly SourceSpeaker[],
  bindingDrafts: readonly SpeakerBindingDraft[],
  currentSourceSpeakerId: string
): DraftPersonOption[] {
  return bindingDrafts.flatMap((draft) => {
    if (draft.sourceSpeakerId === currentSourceSpeakerId) {
      return [];
    }
    if (draft.decision !== "create_new_target" && draft.decision !== "create_new_context") {
      return [];
    }
    const originSpeaker = sourceSpeakers.find((speaker) => speaker.id === draft.sourceSpeakerId);
    if (originSpeaker === undefined || draft.displayName === undefined) {
      return [];
    }

    return [
      {
        originSourceSpeakerId: draft.sourceSpeakerId,
        originSpeakerLabel: originSpeaker.sourceSpeakerLabel,
        displayName: draft.displayName,
        profileClass: draft.decision === "create_new_target" ? "target" : "context"
      }
    ];
  });
}

// Flags a create_new displayName that is already registered by a workspace role or another speaker's draft.
export function duplicateDisplayNameError(
  sourceSpeakerId: string,
  decision: SpeakerDraftDecision | undefined,
  roles: readonly WorkspaceRole[],
  draftDecisions: SpeakerDraftDecisionMap,
  t: TFunction<"roles">
): string | undefined {
  if (decision === undefined || (decision.kind !== "create_new_target" && decision.kind !== "create_new_context")) {
    return undefined;
  }
  const displayName = decision.displayName.trim();
  if (displayName.length === 0) {
    return undefined;
  }

  if (roles.some((role) => role.displayName === displayName)) {
    return t("decision.nameRegistered");
  }
  const takenByOtherSpeaker = Object.entries(draftDecisions).some(([otherSpeakerId, otherDecision]) => {
    if (otherSpeakerId === sourceSpeakerId || otherDecision === undefined) {
      return false;
    }

    return (
      (otherDecision.kind === "create_new_target" || otherDecision.kind === "create_new_context") &&
      otherDecision.displayName.trim() === displayName
    );
  });

  return takenByOtherSpeaker ? t("decision.nameRegistered") : undefined;
}

// Validates role displayName fields before role edit or create-new commit.
export function validateRoleDisplayName(displayName: string): string | undefined {
  return displayName.trim().length === 0 ? "displayName is required." : undefined;
}

// Returns deterministic initials for compact role avatars.
function initialsFromName(value: string): string {
  const initials = value
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return initials === "" ? "PM" : initials;
}

// Builds initial draft decisions from saved server drafts, falling back to committed bindings.
function buildInitialDraftDecisions(
  sourceSpeakers: readonly SourceSpeaker[],
  bindings: readonly SpeakerRoleBinding[],
  bindingDrafts: readonly SpeakerBindingDraft[]
): SpeakerDraftDecisionMap {
  const nextDraft: SpeakerDraftDecisionMap = {};
  for (const sourceSpeaker of sourceSpeakers) {
    const serverDraft = bindingDrafts.find((draft) => draft.sourceSpeakerId === sourceSpeaker.id);
    if (serverDraft !== undefined) {
      nextDraft[sourceSpeaker.id] = decisionFromServerDraft(serverDraft);
      continue;
    }
    const binding = findConfirmedBinding(bindings, sourceSpeaker.id);
    if (binding !== undefined) {
      nextDraft[sourceSpeaker.id] = draftDecisionFromBinding(binding);
    }
  }

  return nextDraft;
}

// Converts an existing binding row into an editable draft decision.
function draftDecisionFromBinding(binding: SpeakerRoleBinding): SpeakerDraftDecision {
  if (binding.action === "other" || binding.workspaceRoleId === undefined) {
    return { kind: "other" };
  }
  if (binding.action === "bind_existing_context" || binding.action === "create_new_context") {
    return { kind: "bind_existing_context", roleId: binding.workspaceRoleId };
  }

  return { kind: "bind_existing_target", roleId: binding.workspaceRoleId };
}

// Converts one radio option into an initialized draft decision.
function nextDraftDecision(
  currentDecision: SpeakerDraftDecision | undefined,
  nextKind: SpeakerDraftDecision["kind"],
  sourceSpeaker: SourceSpeaker
): SpeakerDraftDecision {
  if (currentDecision?.kind === nextKind) {
    return currentDecision;
  }

  if (nextKind === "bind_existing_target") {
    return { kind: "bind_existing_target", roleId: "" };
  }
  if (nextKind === "bind_existing_context") {
    return { kind: "bind_existing_context", roleId: "" };
  }
  if (nextKind === "create_new_target") {
    return { kind: "create_new_target", displayName: sourceSpeaker.sourceSpeakerLabel, note: "" };
  }
  if (nextKind === "create_new_context") {
    return { kind: "create_new_context", displayName: sourceSpeaker.sourceSpeakerLabel, note: "" };
  }

  return { kind: "other" };
}

// Checks whether one draft decision has all fields needed by the draft save contract.
export function isDraftDecisionValid(decision: SpeakerDraftDecision | undefined): boolean {
  if (decision === undefined) {
    return false;
  }
  if (decision.kind === "bind_existing_target" || decision.kind === "bind_existing_context") {
    return decision.roleId.trim().length > 0;
  }
  if (decision.kind === "create_new_target" || decision.kind === "create_new_context") {
    return validateRoleDisplayName(decision.displayName) === undefined;
  }
  if (decision.kind === "bind_draft_person") {
    return decision.originSourceSpeakerId.trim().length > 0;
  }

  return true;
}

// Filters roles by profile class so other never appears in the registry UI.
function rolesByProfileClass(roles: readonly WorkspaceRole[], profileClass: WorkspaceRole["profileClass"]): WorkspaceRole[] {
  return roles.filter((role) => role.profileClass === profileClass);
}

// Builds a compact binding status label for existing confirmed rows.
function bindingStatusLabel(binding: SpeakerRoleBinding | undefined, t: TFunction<"roles">): string {
  return binding === undefined ? t("binding.unbound") : binding.action;
}

// Returns the accent border used for target and context registry panels.
function roleClassBorder(profileClass: WorkspaceRole["profileClass"]): string {
  return profileClass === "target" ? "rgba(139, 92, 246, 0.30)" : "rgba(245, 158, 11, 0.30)";
}

const glassPanelSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(255, 255, 255, 0.10)",
  borderRadius: 3,
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.34)",
  p: { xs: 2.25, md: 2.75 }
} as const;

const speakerAccordionSx = {
  background: "rgba(255, 255, 255, 0.03)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  borderRadius: 2.5,
  boxShadow: "none",
  color: "inherit",
  overflow: "hidden",
  "&.Mui-expanded": {
    margin: 0
  },
  "&::before": {
    display: "none"
  }
} as const;

const panelEyebrowSx = {
  color: "#8a93a8",
  fontSize: "0.72rem",
  fontWeight: 900,
  letterSpacing: "0.06em",
  textTransform: "uppercase"
} as const;

const compactSourceButtonSx = {
  alignItems: "center",
  background: "transparent",
  border: 0,
  color: "inherit",
  cursor: "pointer",
  display: "flex",
  font: "inherit",
  justifyContent: "flex-start",
  minHeight: 40,
  p: 1,
  textAlign: "left",
  width: "100%",
  "&:focus-visible": {
    outline: "2px solid rgba(34, 211, 238, 0.75)",
    outlineOffset: -2
  }
} as const;

const successChipSx = {
  bgcolor: "rgba(52, 211, 153, 0.15)",
  color: "#6ee7b7"
} as const;

const warningChipSx = {
  bgcolor: "rgba(251, 191, 36, 0.14)",
  color: "#fcd34d"
} as const;
