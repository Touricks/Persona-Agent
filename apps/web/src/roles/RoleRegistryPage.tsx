// Client-rendered workspace Role Registry and source-level speaker binding page.

"use client";

import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import {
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
  Menu,
  MenuItem as MuiMenuItem,
  MenuItem,
  IconButton,
  Select,
  Stack,
  TextField,
  Typography
} from "@mui/material";
import { useEffect, useMemo, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import type {
  ConfirmSpeakerBindingRequest,
  SourceBindingSummary,
  SourceSpeaker,
  SpeakerRoleBinding,
  WorkspaceRole
} from "@persona-memory/contracts";
import { AppShell } from "../shell/AppShell";
import { ExpandableListSection } from "../shell/ExpandableListSection";
import {
  confirmSpeakerBinding,
  deletePendingSource,
  findConfirmedBinding,
  loadRoleBindingView,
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
  state: RoleBindingViewState;
  draftDecisions: SpeakerDraftDecisionMap;
  mutationKind: RoleRegistryMutationKind;
  onCommitBindings(): void;
  onDraftDecisionChange(sourceSpeakerId: string, decision: SpeakerDraftDecision): void;
  onRequestDeleteSource(source: SourceBindingSummary): void;
  onSelectSource(sourceDocumentId: string): void;
  onStartRoleEdit(role: WorkspaceRole): void;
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
  | { kind: "other" };

export type SpeakerDraftDecisionMap = Record<string, SpeakerDraftDecision | undefined>;

type CreateNewDraftDecision =
  | Extract<SpeakerDraftDecision, { kind: "create_new_target" }>
  | Extract<SpeakerDraftDecision, { kind: "create_new_context" }>;

interface SplitSourceBindingSummaries {
  pendingSources: SourceBindingSummary[];
  processedSources: SourceBindingSummary[];
}

const decisionOptions: ReadonlyArray<{ kind: SpeakerDraftDecision["kind"]; label: string }> = [
  { kind: "bind_existing_target", label: "Existing target" },
  { kind: "create_new_target", label: "New target" },
  { kind: "bind_existing_context", label: "Existing context" },
  { kind: "create_new_context", label: "New context" },
  { kind: "other", label: "Other" }
];

// Renders the stateful Role Registry page inside the workspace shell.
export function RoleRegistryPage({ workspaceId, initialSourceDocumentId }: RoleRegistryPageProps): ReactNode {
  const [requestedSourceDocumentId, setRequestedSourceDocumentId] = useState(initialSourceDocumentId);
  const [viewState, setViewState] = useState<RoleBindingViewState>({ status: "loading" });
  const [draftDecisions, setDraftDecisions] = useState<SpeakerDraftDecisionMap>({});
  const [mutationKind, setMutationKind] = useState<RoleRegistryMutationKind>("idle");
  const [actionError, setActionError] = useState<RoleBindingApiErrorState>();
  const [roleEditDraft, setRoleEditDraft] = useState<RoleEditDraft>();
  const [roleEditValidationError, setRoleEditValidationError] = useState<string>();
  const [deleteSourceTarget, setDeleteSourceTarget] = useState<SourceBindingSummary>();

  useEffect(() => {
    let cancelled = false;
    setViewState({ status: "loading" });
    void loadRoleBindingView(workspaceId, requestedSourceDocumentId).then((nextState) => {
      if (!cancelled) {
        setViewState(nextState);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [workspaceId, requestedSourceDocumentId]);

  useEffect(() => {
    if (viewState.status !== "ready") {
      return;
    }

    setDraftDecisions(buildInitialDraftDecisions(viewState.sourceSpeakers, viewState.bindings));
  }, [viewState]);

  // Selects a source, refreshes the binding view, and keeps the URL shareable.
  function handleSelectSource(sourceDocumentId: string): void {
    setRequestedSourceDocumentId(sourceDocumentId);
    setActionError(undefined);
    window.history.replaceState(null, "", `/workspaces/${encodeURIComponent(workspaceId)}/roles?sourceDocumentId=${encodeURIComponent(sourceDocumentId)}`);
  }

  // Stores one uncommitted speaker decision in local draft state.
  function handleDraftDecisionChange(sourceSpeakerId: string, decision: SpeakerDraftDecision): void {
    setDraftDecisions((current) => ({ ...current, [sourceSpeakerId]: decision }));
    setActionError(undefined);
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
    window.history.replaceState(null, "", `/workspaces/${encodeURIComponent(workspaceId)}/roles`);
    await reloadViewState(undefined);
    setMutationKind("idle");
  }

  // Commits the complete active-source draft to Postgres through the Product API.
  async function handleCommitBindings(): Promise<void> {
    if (viewState.status !== "ready" || viewState.selectedSourceDocumentId === undefined) {
      return;
    }

    const request = buildConfirmSpeakerBindingRequest(viewState.sourceSpeakers, draftDecisions);
    if (request === undefined) {
      return;
    }

    setMutationKind("committing");
    setActionError(undefined);
    const result = await confirmSpeakerBinding(workspaceId, viewState.selectedSourceDocumentId, request);
    if ("status" in result && result.status === "error") {
      setActionError(result);
      setMutationKind("idle");
      return;
    }

    setDraftDecisions({});
    await reloadViewState(viewState.selectedSourceDocumentId);
    setMutationKind("idle");
  }

  // Reloads the current Role Registry API read model.
  async function reloadViewState(sourceDocumentId: string | undefined): Promise<void> {
    const nextState = await loadRoleBindingView(workspaceId, sourceDocumentId);
    setViewState(nextState);
  }

  return (
    <AppShell activeRoute="roles" workspaceId={workspaceId}>
      <Box
        data-screen-label="Roles / Binding"
        sx={{
          display: "flex",
          flexDirection: "column",
          height: { xs: "auto", lg: "100%" },
          maxWidth: 1180,
          minHeight: 0,
          overflow: { xs: "visible", lg: "hidden" }
        }}
      >
        <Stack spacing={0.75} sx={{ flexShrink: 0 }}>
          <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
            Role Registry
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.6, maxWidth: 720 }}>
            Bind document-local speakers to workspace people before starting Profile Build.
          </Typography>
        </Stack>

        {actionError === undefined ? null : (
          <Alert severity="error" sx={{ flexShrink: 0, mt: 2 }}>
            <Typography component="p" sx={{ fontWeight: 800 }}>
              {actionError.errorCode}
            </Typography>
            <Typography component="p">{actionError.message}</Typography>
          </Alert>
        )}

        <RoleRegistryContent
          draftDecisions={draftDecisions}
          mutationKind={mutationKind}
          onCommitBindings={() => {
            void handleCommitBindings();
          }}
          onDraftDecisionChange={handleDraftDecisionChange}
          onRequestDeleteSource={handleRequestDeleteSource}
          onSelectSource={handleSelectSource}
          onStartRoleEdit={handleStartRoleEdit}
          state={viewState}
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
      </Box>
    </AppShell>
  );
}

// Renders loading, error, empty, and data-ready Role Registry states.
export function RoleRegistryContent({
  state,
  draftDecisions,
  mutationKind,
  onSelectSource,
  onDraftDecisionChange,
  onCommitBindings,
  onStartRoleEdit,
  onRequestDeleteSource,
  expandListsForServerRender = false
}: RoleRegistryContentProps): ReactNode {
  if (state.status === "loading") {
    return (
      <Box sx={{ ...glassPanelSx, mt: 3, maxWidth: 520 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <CircularProgress size={20} />
          <Typography>Loading role registry</Typography>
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
    <Box sx={{ flex: { lg: 1 }, minHeight: 0, mt: 2, overflow: { xs: "visible", lg: "hidden" } }}>
      <RoleRegistryReadyContent
        expandListsForServerRender={expandListsForServerRender}
        draftDecisions={draftDecisions}
        mutationKind={mutationKind}
        onCommitBindings={onCommitBindings}
        onDraftDecisionChange={onDraftDecisionChange}
        onRequestDeleteSource={onRequestDeleteSource}
        onSelectSource={onSelectSource}
        onStartRoleEdit={onStartRoleEdit}
        state={state}
      />
    </Box>
  );
}

// Renders source selection, target/context people, and speaker decision controls.
function RoleRegistryReadyContent({
  state,
  draftDecisions,
  mutationKind,
  onSelectSource,
  onDraftDecisionChange,
  onCommitBindings,
  onStartRoleEdit,
  onRequestDeleteSource,
  expandListsForServerRender = false
}: {
  expandListsForServerRender?: boolean;
  state: RoleBindingReadyState;
  draftDecisions: SpeakerDraftDecisionMap;
  mutationKind: RoleRegistryMutationKind;
  onSelectSource(sourceDocumentId: string): void;
  onDraftDecisionChange(sourceSpeakerId: string, decision: SpeakerDraftDecision): void;
  onCommitBindings(): void;
  onStartRoleEdit(role: WorkspaceRole): void;
  onRequestDeleteSource(source: SourceBindingSummary): void;
}): ReactNode {
  const sources = useMemo(() => splitSourcesByBindingStatus(state.sources), [state.sources]);
  const targetRoles = useMemo(() => rolesByProfileClass(state.roles, "target"), [state.roles]);
  const contextRoles = useMemo(() => rolesByProfileClass(state.roles, "context"), [state.roles]);
  const activeSource = state.sources.find((source) => source.sourceDocumentId === state.selectedSourceDocumentId);
  const decidedSpeakerCount = countValidDraftDecisions(state.sourceSpeakers, draftDecisions);
  const commitEnabled = activeSource?.bindingStatus === "pending" && canCommitDraftDecisions(state.sourceSpeakers, draftDecisions);

  return (
    <Stack spacing={2.25} sx={{ height: { xs: "auto", lg: "100%" }, minHeight: 0, overflow: { xs: "visible", lg: "hidden" } }}>
      <Box sx={{ flexShrink: 0 }}>
        <RolePeopleSection onStartRoleEdit={onStartRoleEdit} roles={state.roles} />
      </Box>
      <Grid container spacing={2.25} sx={{ flex: { lg: 1 }, minHeight: 0 }}>
        <Grid size={{ xs: 12, lg: 8 }} sx={{ height: { lg: "100%" }, minHeight: 0 }}>
          <SpeakerBindingPanel
            activeSource={activeSource}
            commitEnabled={commitEnabled}
            contextRoles={contextRoles}
            decidedSpeakerCount={decidedSpeakerCount}
            draftDecisions={draftDecisions}
            isCommitting={mutationKind === "committing"}
            onCommitBindings={onCommitBindings}
            onDraftDecisionChange={onDraftDecisionChange}
            sourceSpeakers={state.sourceSpeakers}
            targetRoles={targetRoles}
            totalSpeakerCount={state.sourceSpeakers.length}
            bindings={state.bindings}
          />
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }} sx={{ height: { lg: "100%" }, minHeight: 0 }}>
          <SourceLists
            expandListsForServerRender={expandListsForServerRender}
            onRequestDeleteSource={onRequestDeleteSource}
            onSelectSource={onSelectSource}
            pendingSources={sources.pendingSources}
            processedSources={sources.processedSources}
            selectedSourceDocumentId={state.selectedSourceDocumentId}
          />
        </Grid>
      </Grid>
    </Stack>
  );
}

// Renders target and context people in the workspace role registry.
function RolePeopleSection({
  roles,
  onStartRoleEdit
}: {
  roles: WorkspaceRole[];
  onStartRoleEdit(role: WorkspaceRole): void;
}): ReactNode {
  const targetRoles = rolesByProfileClass(roles, "target");
  const contextRoles = rolesByProfileClass(roles, "context");

  return (
    <Grid container spacing={2.25}>
      <Grid size={{ xs: 12, md: 6 }}>
        <RoleClassPanel onStartRoleEdit={onStartRoleEdit} profileClass="target" roles={targetRoles} title="Target people" />
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <RoleClassPanel onStartRoleEdit={onStartRoleEdit} profileClass="context" roles={contextRoles} title="Context people" />
      </Grid>
    </Grid>
  );
}

// Renders one role-class list for target or context registry people.
function RoleClassPanel({
  title,
  profileClass,
  roles,
  onStartRoleEdit
}: {
  title: string;
  profileClass: WorkspaceRole["profileClass"];
  roles: WorkspaceRole[];
  onStartRoleEdit(role: WorkspaceRole): void;
}): ReactNode {
  return (
    <Box sx={{ ...glassPanelSx, borderColor: roleClassBorder(profileClass), display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <Stack spacing={1.5} sx={{ minHeight: 0 }}>
        <Box sx={{ alignItems: "center", display: "flex", gap: 1.5, justifyContent: "space-between" }}>
          <Typography component="h2" data-testid={`role-class-panel-title-${profileClass}`} sx={panelEyebrowSx}>
            {title}
          </Typography>
          <Chip label={roles.length} size="small" sx={{ bgcolor: "rgba(255, 255, 255, 0.08)", color: "text.secondary", fontWeight: 800 }} />
        </Box>
        {roles.length === 0 ? (
          <Typography sx={{ color: "text.secondary" }}>No {profileClass} people</Typography>
        ) : (
          <Box
            data-testid={`role-class-list-${profileClass}`}
            sx={{ maxHeight: { xs: 300, lg: "clamp(200px, 32vh, 300px)" }, minHeight: 0, overflowY: "auto", pr: 0.5 }}
          >
            <Stack spacing={1.25}>
              {roles.map((role) => (
                <RoleListItem key={role.id} onStartRoleEdit={onStartRoleEdit} role={role} />
              ))}
            </Stack>
          </Box>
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
                {role.note.length === 0 ? "No note" : role.note}
              </Typography>
            </Stack>
          </Box>
          <IconButton
            aria-controls={isMenuOpen ? `role-actions-${role.id}` : undefined}
            aria-expanded={isMenuOpen ? "true" : undefined}
            aria-haspopup="menu"
            aria-label="Role actions"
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
              Edit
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
  onSelectSource,
  onRequestDeleteSource,
  expandListsForServerRender = false
}: {
  expandListsForServerRender?: boolean;
  pendingSources: SourceBindingSummary[];
  processedSources: SourceBindingSummary[];
  selectedSourceDocumentId: string | undefined;
  onSelectSource(sourceDocumentId: string): void;
  onRequestDeleteSource(source: SourceBindingSummary): void;
}): ReactNode {
  const newestProcessedSource = [...processedSources].sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];

  return (
    <Stack spacing={2} sx={{ height: "100%", minHeight: 0, overflowY: "auto", pr: 0.5 }}>
      <Box sx={{ ...glassPanelSx, borderColor: "rgba(245, 158, 11, 0.28)", p: 2 }}>
        <Stack spacing={1.4}>
          <Box sx={{ alignItems: "center", display: "flex", gap: 1, justifyContent: "space-between" }}>
            <Typography component="h2" data-testid="pending-sources-title" sx={panelEyebrowSx}>
              Pending source queue
            </Typography>
            <Chip label={pendingSources.length} size="small" sx={{ bgcolor: "rgba(245, 158, 11, 0.16)", color: "#fcd34d" }} />
          </Box>
          {pendingSources.length === 0 ? (
            <Typography sx={{ color: "text.secondary" }}>No pending sources.</Typography>
          ) : (
            <Box
              data-testid="pending-sources-list"
              sx={{ maxHeight: { lg: "clamp(160px, 24vh, 280px)" }, minHeight: 0, overflowY: { lg: "auto" }, pr: { lg: 0.5 } }}
            >
              <Stack spacing={1.4}>
                {pendingSources.map((source) => (
                  <SourceListItem
                    key={source.sourceDocumentId}
                    onRequestDeleteSource={onRequestDeleteSource}
                    onSelectSource={onSelectSource}
                    selected={source.sourceDocumentId === selectedSourceDocumentId}
                    source={source}
                  />
                ))}
              </Stack>
            </Box>
          )}
        </Stack>
      </Box>

      <Box sx={{ ...glassPanelSx, borderColor: "rgba(45, 212, 191, 0.24)", p: 2 }}>
        <Stack spacing={1.4}>
          <Box sx={{ alignItems: "center", display: "flex", gap: 1, justifyContent: "space-between" }}>
            <Typography component="h2" data-testid="processed-sources-title" sx={panelEyebrowSx}>
              Processed source history
            </Typography>
            <Chip label={processedSources.length} size="small" sx={{ bgcolor: "rgba(45, 212, 191, 0.14)", color: "#5eead4" }} />
          </Box>
          {newestProcessedSource === undefined ? (
            <Typography sx={{ color: "text.secondary" }}>No processed sources.</Typography>
          ) : (
            <ExpandableListSection
              count={processedSources.length}
              dialogTitle="All processed sources"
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
  onSelectSource,
  onRequestDeleteSource
}: {
  source: SourceBindingSummary;
  selected: boolean;
  onSelectSource(sourceDocumentId: string): void;
  onRequestDeleteSource?: (source: SourceBindingSummary) => void;
}): ReactNode {
  const progress = source.speakerCount === 0 ? 0 : (source.confirmedBindingCount / source.speakerCount) * 100;

  return (
    <Box
      data-testid={`source-list-item-${source.sourceDocumentId}`}
      sx={{
        background: selected ? "rgba(251, 191, 36, 0.10)" : "rgba(255, 255, 255, 0.03)",
        border: "1px solid",
        borderColor: selected ? "rgba(251, 191, 36, 0.50)" : "rgba(255, 255, 255, 0.08)",
        borderRadius: 2.25,
        p: 1.25
      }}
    >
      <Stack spacing={1}>
        <Box sx={{ alignItems: "flex-start", display: "flex", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{source.filename ?? "Untitled source"}</Typography>
            <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
              Imported {source.createdAt}
            </Typography>
          </Stack>
          <Chip label={source.bindingStatus} size="small" sx={source.bindingStatus === "processed" ? successChipSx : warningChipSx} />
        </Box>
        <LinearProgress value={progress} variant="determinate" />
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={source.parseStatus} size="small" />
          <Chip label={`${source.confirmedBindingCount}/${source.speakerCount} bound`} size="small" />
          <Chip label={`${source.canonicalMessageCount} messages`} size="small" />
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
          <Button onClick={() => onSelectSource(source.sourceDocumentId)} size="small" variant={selected ? "contained" : "outlined"}>
            Select source
          </Button>
          {source.bindingStatus === "pending" && source.canDelete && onRequestDeleteSource !== undefined ? (
            <Button
              color="error"
              onClick={() => onRequestDeleteSource(source)}
              size="small"
              startIcon={<DeleteOutlineOutlinedIcon />}
              variant="outlined"
            >
              Delete pending source
            </Button>
          ) : null}
        </Box>
      </Stack>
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
            <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{source.filename ?? "Untitled source"}</Typography>
            <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
              Imported {source.createdAt}
            </Typography>
          </Stack>
          <Chip label="processed" size="small" sx={successChipSx} />
        </Box>
        <LinearProgress value={progress} variant="determinate" />
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={source.parseStatus} size="small" />
          <Chip label={`${source.confirmedBindingCount}/${source.speakerCount} bound`} size="small" />
          <Chip label={`${source.canonicalMessageCount} messages`} size="small" />
          <Chip label="Binding locked" size="small" />
        </Box>
        <Button onClick={() => onSelectSource(source.sourceDocumentId)} size="small" variant={selected ? "contained" : "outlined"}>
          View history
        </Button>
      </Stack>
    </Box>
  );
}

// Renders the active source speaker decision workflow.
function SpeakerBindingPanel({
  activeSource,
  sourceSpeakers,
  bindings,
  draftDecisions,
  targetRoles,
  contextRoles,
  decidedSpeakerCount,
  totalSpeakerCount,
  commitEnabled,
  isCommitting,
  onDraftDecisionChange,
  onCommitBindings
}: {
  activeSource: SourceBindingSummary | undefined;
  sourceSpeakers: SourceSpeaker[];
  bindings: SpeakerRoleBinding[];
  draftDecisions: SpeakerDraftDecisionMap;
  targetRoles: WorkspaceRole[];
  contextRoles: WorkspaceRole[];
  decidedSpeakerCount: number;
  totalSpeakerCount: number;
  commitEnabled: boolean;
  isCommitting: boolean;
  onDraftDecisionChange(sourceSpeakerId: string, decision: SpeakerDraftDecision): void;
  onCommitBindings(): void;
}): ReactNode {
  if (activeSource === undefined) {
    return (
      <Box sx={{ ...glassPanelSx, borderColor: "rgba(139, 92, 246, 0.26)", height: "100%" }}>
        <Typography component="h2" data-testid="speaker-binding-panel-title" sx={panelEyebrowSx}>
          Source Speaker Binding
        </Typography>
        <Typography sx={{ color: "text.secondary", mt: 1.2 }}>Select a pending source to bind source speakers.</Typography>
      </Box>
    );
  }

  if (activeSource.bindingStatus === "processed") {
    return (
      <Box sx={{ ...glassPanelSx, borderColor: "rgba(45, 212, 191, 0.24)", height: "100%" }}>
        <Stack spacing={1.5}>
          <Typography component="h2" data-testid="speaker-binding-panel-title" sx={panelEyebrowSx}>
            Source binding locked
          </Typography>
          <Typography component="h3" variant="h3">
            {activeSource.filename ?? "Untitled source"}
          </Typography>
          <Chip label={`${activeSource.confirmedBindingCount}/${activeSource.speakerCount} speakers processed`} size="small" sx={{ ...successChipSx, width: "fit-content" }} />
          <Typography sx={{ color: "text.secondary" }}>Processed source metadata remains in history. Binding locked for this P0 view.</Typography>
        </Stack>
      </Box>
    );
  }

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(139, 92, 246, 0.30)", display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <Stack spacing={1.5} sx={{ height: "100%", minHeight: 0 }}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.5}>
            <Typography component="h2" data-testid="speaker-binding-panel-title" sx={panelEyebrowSx}>
              Source Speaker Binding
            </Typography>
            <Typography component="h3" variant="h3">
              {activeSource.filename ?? activeSource.sourceDocumentId}
            </Typography>
          </Stack>
          <Chip label={`${decidedSpeakerCount}/${totalSpeakerCount} speakers decided`} size="small" sx={warningChipSx} />
        </Box>

        <Box sx={{ background: "rgba(139, 92, 246, 0.08)", border: "1px solid rgba(139, 92, 246, 0.25)", borderRadius: 2.5, color: "#e0d4fc", p: 1.5 }}>
          <Typography component="p">Target = gets a full Persona profile and can chat.</Typography>
          <Typography component="p">Context = appears only inside a target&apos;s relationship memory.</Typography>
          <Typography component="p">Other = excluded from profile building.</Typography>
        </Box>

        {sourceSpeakers.length === 0 ? (
          <Typography sx={{ color: "text.secondary" }}>No source speakers loaded for this source.</Typography>
        ) : (
          <Box data-testid="speaker-binding-decision-list" sx={{ flex: 1, maxHeight: { xs: 420, lg: "none" }, minHeight: 0, overflowY: "auto", pr: 0.5 }}>
            <Stack spacing={1.5}>
              {sourceSpeakers.map((sourceSpeaker) => (
                <BindingDecisionControl
                  key={sourceSpeaker.id}
                  binding={findConfirmedBinding(bindings, sourceSpeaker.id)}
                  contextRoles={contextRoles}
                  decision={draftDecisions[sourceSpeaker.id]}
                  onDecisionChange={(decision) => onDraftDecisionChange(sourceSpeaker.id, decision)}
                  sourceSpeaker={sourceSpeaker}
                  targetRoles={targetRoles}
                />
              ))}
            </Stack>
          </Box>
        )}

        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Typography sx={{ color: "text.secondary" }}>
            {decidedSpeakerCount}/{totalSpeakerCount} speakers decided
          </Typography>
          <Button disabled={!commitEnabled || isCommitting} onClick={onCommitBindings} variant="contained">
            {isCommitting ? "Committing" : "Commit bindings"}
          </Button>
        </Box>
      </Stack>
    </Box>
  );
}

// Renders one source speaker and its draft decision controls.
export function BindingDecisionControl({
  sourceSpeaker,
  binding,
  decision,
  targetRoles,
  contextRoles,
  onDecisionChange
}: {
  sourceSpeaker: SourceSpeaker;
  binding: SpeakerRoleBinding | undefined;
  decision: SpeakerDraftDecision | undefined;
  targetRoles: WorkspaceRole[];
  contextRoles: WorkspaceRole[];
  onDecisionChange(decision: SpeakerDraftDecision): void;
}): ReactNode {
  const selectedKind = decision?.kind ?? "";

  return (
    <Box data-testid={`binding-decision-control-${sourceSpeaker.id}`} sx={{ background: "rgba(255, 255, 255, 0.03)", border: "1px solid rgba(255, 255, 255, 0.08)", borderRadius: 2.5, p: 1.55 }}>
      <Stack spacing={1.5}>
        <Box sx={{ alignItems: "flex-start", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 900 }}>{sourceSpeaker.sourceSpeakerLabel}</Typography>
            <Typography sx={{ color: "text.secondary" }}>{sourceSpeaker.messageCount} messages</Typography>
          </Stack>
          <Chip label={bindingStatusLabel(binding)} size="small" sx={binding === undefined ? warningChipSx : successChipSx} />
        </Box>

        <Box sx={{ display: "grid", gap: 0.75, gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))" }}>
          {decisionOptions.map((option) => {
            const disabled =
              (option.kind === "bind_existing_target" && targetRoles.length === 0) ||
              (option.kind === "bind_existing_context" && contextRoles.length === 0);

            return (
              <DecisionOptionButton
                disabled={disabled}
                key={option.kind}
                label={option.label}
                onClick={() => onDecisionChange(nextDraftDecision(decision, option.kind, sourceSpeaker))}
                selected={selectedKind === option.kind}
              />
            );
          })}
        </Box>

        {decision?.kind === "bind_existing_target" ? (
          <ExistingRoleSelect
            label="Existing target role"
            onRoleChange={(roleId) => onDecisionChange({ kind: "bind_existing_target", roleId })}
            roles={targetRoles}
            value={decision.roleId}
          />
        ) : null}

        {decision?.kind === "bind_existing_context" ? (
          <ExistingRoleSelect
            label="Existing context role"
            onRoleChange={(roleId) => onDecisionChange({ kind: "bind_existing_context", roleId })}
            roles={contextRoles}
            value={decision.roleId}
          />
        ) : null}

        {decision?.kind === "create_new_target" ? (
          <NewRoleFields
            decision={decision}
            onChange={(nextDecision) => onDecisionChange(nextDecision)}
            profileClass="target"
          />
        ) : null}

        {decision?.kind === "create_new_context" ? (
          <NewRoleFields
            decision={decision}
            onChange={(nextDecision) => onDecisionChange(nextDecision)}
            profileClass="context"
          />
        ) : null}
      </Stack>
    </Box>
  );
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

// Renders a select field for binding a speaker to an existing role.
function ExistingRoleSelect({
  label,
  value,
  roles,
  onRoleChange
}: {
  label: string;
  value: string;
  roles: WorkspaceRole[];
  onRoleChange(roleId: string): void;
}): ReactNode {
  const labelId = `${label.replace(/\s+/gu, "-").toLowerCase()}-label`;

  return (
    <FormControl fullWidth error={value.length === 0} size="small">
      <InputLabel id={labelId}>{label}</InputLabel>
      <Select label={label} labelId={labelId} onChange={(event) => onRoleChange(String(event.target.value))} value={value}>
        {roles.map((role) => (
          <MenuItem key={role.id} value={role.id}>
            {role.displayName}
          </MenuItem>
        ))}
      </Select>
      {value.length === 0 ? <FormHelperText>Select one existing role before commit.</FormHelperText> : null}
    </FormControl>
  );
}

// Renders display fields for creating a new target or context role.
function NewRoleFields({
  decision,
  profileClass,
  onChange
}: {
  decision: CreateNewDraftDecision;
  profileClass: "target" | "context";
  onChange(decision: CreateNewDraftDecision): void;
}): ReactNode {
  const displayNameError = validateRoleDisplayName(decision.displayName);

  return (
    <Stack spacing={1}>
      <TextField
        error={displayNameError !== undefined}
        fullWidth
        helperText={displayNameError}
        label={`New ${profileClass} displayName`}
        onChange={(event) => onChange({ ...decision, displayName: event.target.value })}
        size="small"
        value={decision.displayName}
      />
      <TextField
        fullWidth
        label={`New ${profileClass} note`}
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
  return (
    <Dialog fullWidth maxWidth="sm" onClose={onClose} open={draft !== undefined}>
      <Box component="form" onSubmit={onSubmit}>
        <DialogTitle>Edit role</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              error={validationError !== undefined}
              fullWidth
              helperText={validationError}
              label="displayName"
              onChange={(event) => onDisplayNameChange(event.target.value)}
              value={draft?.displayName ?? ""}
            />
            <TextField
              fullWidth
              label="note"
              multiline
              minRows={3}
              onChange={(event) => onNoteChange(event.target.value)}
              value={draft?.note ?? ""}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={isSaving} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={isSaving} type="submit" variant="contained">
            {isSaving ? "Saving" : "Save role"}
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
  return (
    <Dialog fullWidth maxWidth="sm" onClose={onClose} open={source !== undefined}>
      <DialogTitle>Delete pending source</DialogTitle>
      <DialogContent>
        <Stack spacing={1}>
          <Typography>{source?.filename ?? source?.sourceDocumentId}</Typography>
          <Typography sx={{ color: "text.secondary" }}>
            Pending unbound source metadata and parsed rows will be removed. Processed source history is not deleted from this view.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={isDeleting} onClick={onClose}>
          Cancel
        </Button>
        <Button color="error" disabled={isDeleting} onClick={onConfirm} variant="contained">
          {isDeleting ? "Deleting" : "Delete pending source"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Splits source summaries into pending work and immutable source history.
export function splitSourcesByBindingStatus(sources: readonly SourceBindingSummary[]): SplitSourceBindingSummaries {
  return {
    pendingSources: sources.filter((source) => source.bindingStatus === "pending"),
    processedSources: sources.filter((source) => source.bindingStatus === "processed")
  };
}

// Counts source speakers whose draft decisions are valid for commit.
export function countValidDraftDecisions(sourceSpeakers: readonly SourceSpeaker[], draftDecisions: SpeakerDraftDecisionMap): number {
  return sourceSpeakers.filter((sourceSpeaker) => isDraftDecisionValid(draftDecisions[sourceSpeaker.id])).length;
}

// Returns true when every parsed source speaker has exactly one valid draft decision.
export function canCommitDraftDecisions(sourceSpeakers: readonly SourceSpeaker[], draftDecisions: SpeakerDraftDecisionMap): boolean {
  return sourceSpeakers.length > 0 && countValidDraftDecisions(sourceSpeakers, draftDecisions) === sourceSpeakers.length;
}

// Builds the bulk binding request submitted to the Product API.
export function buildConfirmSpeakerBindingRequest(
  sourceSpeakers: readonly SourceSpeaker[],
  draftDecisions: SpeakerDraftDecisionMap
): ConfirmSpeakerBindingRequest | undefined {
  if (!canCommitDraftDecisions(sourceSpeakers, draftDecisions)) {
    return undefined;
  }

  return {
    decisions: sourceSpeakers.map((sourceSpeaker) => {
      const decision = draftDecisions[sourceSpeaker.id];
      if (decision === undefined) {
        throw new Error(`Missing draft decision for source speaker '${sourceSpeaker.id}'.`);
      }

      return speakerDraftDecisionToRequest(sourceSpeaker.id, decision);
    })
  };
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

// Builds initial draft decisions from existing confirmed bindings.
function buildInitialDraftDecisions(sourceSpeakers: readonly SourceSpeaker[], bindings: readonly SpeakerRoleBinding[]): SpeakerDraftDecisionMap {
  const nextDraft: SpeakerDraftDecisionMap = {};
  for (const sourceSpeaker of sourceSpeakers) {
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

// Checks whether one draft decision has all fields needed by the API contract.
function isDraftDecisionValid(decision: SpeakerDraftDecision | undefined): boolean {
  if (decision === undefined) {
    return false;
  }
  if (decision.kind === "bind_existing_target" || decision.kind === "bind_existing_context") {
    return decision.roleId.trim().length > 0;
  }
  if (decision.kind === "create_new_target" || decision.kind === "create_new_context") {
    return validateRoleDisplayName(decision.displayName) === undefined;
  }

  return true;
}

// Converts one valid draft decision into the public five-decision request shape.
function speakerDraftDecisionToRequest(sourceSpeakerId: string, decision: SpeakerDraftDecision): ConfirmSpeakerBindingRequest["decisions"][number] {
  if (decision.kind === "bind_existing_target") {
    return { sourceSpeakerId, decision: "bind_existing_target", roleId: decision.roleId };
  }
  if (decision.kind === "bind_existing_context") {
    return { sourceSpeakerId, decision: "bind_existing_context", roleId: decision.roleId };
  }
  if (decision.kind === "create_new_target") {
    return {
      sourceSpeakerId,
      decision: "create_new_target",
      displayName: decision.displayName.trim(),
      ...(decision.note.trim().length === 0 ? {} : { note: decision.note })
    };
  }
  if (decision.kind === "create_new_context") {
    return {
      sourceSpeakerId,
      decision: "create_new_context",
      displayName: decision.displayName.trim(),
      ...(decision.note.trim().length === 0 ? {} : { note: decision.note })
    };
  }

  return { sourceSpeakerId, decision: "other" };
}

// Filters roles by profile class so other never appears in the registry UI.
function rolesByProfileClass(roles: readonly WorkspaceRole[], profileClass: WorkspaceRole["profileClass"]): WorkspaceRole[] {
  return roles.filter((role) => role.profileClass === profileClass);
}

// Builds a compact binding status label for existing confirmed rows.
function bindingStatusLabel(binding: SpeakerRoleBinding | undefined): string {
  return binding === undefined ? "Unbound" : binding.action;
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

const panelEyebrowSx = {
  color: "#8a93a8",
  fontSize: "0.72rem",
  fontWeight: 900,
  letterSpacing: "0.06em",
  textTransform: "uppercase"
} as const;

const successChipSx = {
  bgcolor: "rgba(52, 211, 153, 0.15)",
  color: "#6ee7b7"
} as const;

const warningChipSx = {
  bgcolor: "rgba(251, 191, 36, 0.14)",
  color: "#fcd34d"
} as const;
