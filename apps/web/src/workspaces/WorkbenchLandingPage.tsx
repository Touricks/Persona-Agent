// Client-rendered Workspace Catalog landing page for the PersonaMemory workbench.

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  Stack,
  TextField,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import type { WorkspaceSummary } from "@persona-memory/contracts";

import { AppShell } from "../shell/AppShell";
import {
  bulkDeleteWorkspaces,
  createWorkspace,
  deleteWorkspace,
  loadWorkspaceCatalog,
  removeWorkspaceFromCatalog,
  renameWorkspace,
  upsertWorkspaceInCatalog,
  type WorkspaceApiErrorState,
  type WorkspaceCatalogState
} from "./workspace-client";

interface WorkbenchLandingPageProps {
  initialState?: WorkspaceCatalogState;
}

// Renders the root Workbench Landing catalog surface.
export function WorkbenchLandingPage({ initialState }: WorkbenchLandingPageProps): ReactNode {
  const [catalogState, setCatalogState] = useState<WorkspaceCatalogState>(initialState ?? { status: "loading" });
  const [displayName, setDisplayName] = useState("");
  const [renameWorkspaceId, setRenameWorkspaceId] = useState<string | undefined>(undefined);
  const [renameDisplayName, setRenameDisplayName] = useState("");
  const [mutationError, setMutationError] = useState<WorkspaceApiErrorState | undefined>(undefined);
  const [successMessage, setSuccessMessage] = useState<string | undefined>(undefined);
  const [isMutating, setIsMutating] = useState(false);
  const [selectedWorkspaceIds, setSelectedWorkspaceIds] = useState<string[]>([]);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);
  const readyWorkspaces = catalogState.status === "ready" ? catalogState.workspaces : [];
  const selectedWorkspaces = getSelectedWorkspaces(readyWorkspaces, selectedWorkspaceIds);

  useEffect(() => {
    if (initialState !== undefined) {
      return;
    }

    let isActive = true;

    // Loads catalog state after the client page mounts.
    async function loadCatalog(): Promise<void> {
      const nextState = await loadWorkspaceCatalog();
      if (isActive) {
        setCatalogState(nextState);
      }
    }

    void loadCatalog();

    return () => {
      isActive = false;
    };
  }, [initialState]);

  // Refreshes the catalog from the Product API.
  async function handleRefresh(): Promise<void> {
    setCatalogState({ status: "loading" });
    setMutationError(undefined);
    setSuccessMessage(undefined);
    setSelectedWorkspaceIds([]);
    setCatalogState(await loadWorkspaceCatalog());
  }

  // Creates a workspace from the landing form.
  async function handleCreateWorkspace(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setIsMutating(true);
    setMutationError(undefined);
    setSuccessMessage(undefined);

    const result = await createWorkspace(displayName);
    if (result.status === "ready") {
      setCatalogState((current) => ({
        status: "ready",
        workspaces: upsertWorkspaceInCatalog(current.status === "ready" ? current.workspaces : [], result.workspace)
      }));
      setDisplayName("");
    } else if (result.status === "error") {
      setMutationError(result);
    } else if (result.status === "not-found") {
      setMutationError({ status: "error", errorCode: "WORKSPACE_NOT_FOUND", message: result.message });
    }

    setIsMutating(false);
  }

  // Starts inline rename mode for one workspace.
  function handleStartRename(workspace: WorkspaceSummary): void {
    setRenameWorkspaceId(workspace.id);
    setRenameDisplayName(workspace.displayName);
    setMutationError(undefined);
  }

  // Cancels inline rename mode.
  function handleCancelRename(): void {
    setRenameWorkspaceId(undefined);
    setRenameDisplayName("");
  }

  // Saves a workspace rename through the PATCH route.
  async function handleRenameWorkspace(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (renameWorkspaceId === undefined) {
      return;
    }

    setIsMutating(true);
    setMutationError(undefined);
    setSuccessMessage(undefined);

    const result = await renameWorkspace(renameWorkspaceId, renameDisplayName);
    if (result.status === "ready") {
      setCatalogState((current) => ({
        status: "ready",
        workspaces: upsertWorkspaceInCatalog(current.status === "ready" ? current.workspaces : [], result.workspace)
      }));
      handleCancelRename();
    } else if (result.status === "error") {
      setMutationError(result);
    } else if (result.status === "not-found") {
      setMutationError({ status: "error", errorCode: "WORKSPACE_NOT_FOUND", message: result.message });
    }

    setIsMutating(false);
  }

  // Toggles one workspace in the in-memory bulk selection set.
  function handleToggleWorkspaceSelection(workspaceId: string): void {
    setSelectedWorkspaceIds((current) => toggleWorkspaceSelection(current, workspaceId));
    setSuccessMessage(undefined);
  }

  // Selects every workspace currently visible in the catalog.
  function handleSelectAllVisibleWorkspaces(): void {
    setSelectedWorkspaceIds(selectAllWorkspaceIds(readyWorkspaces));
    setSuccessMessage(undefined);
  }

  // Clears the in-memory bulk selection set.
  function handleClearSelection(): void {
    setSelectedWorkspaceIds([]);
    setSuccessMessage(undefined);
  }

  // Opens the bulk deletion confirmation only when the selection is valid.
  function handleOpenBulkDeleteDialog(): void {
    if (selectedWorkspaces.length === 0) {
      return;
    }

    setBulkDeleteDialogOpen(true);
  }

  // Closes the bulk deletion confirmation without changing selection.
  function handleCloseBulkDeleteDialog(): void {
    setBulkDeleteDialogOpen(false);
  }

  // Deletes selected workspaces through the all-or-nothing bulk API route.
  async function handleConfirmBulkDelete(): Promise<void> {
    if (selectedWorkspaces.length === 0) {
      return;
    }

    const workspaceIds = selectedWorkspaces.map((workspace) => workspace.id);
    setIsMutating(true);
    setMutationError(undefined);
    setSuccessMessage(undefined);

    const result = await bulkDeleteWorkspaces(workspaceIds);
    if ("deletedWorkspaceIds" in result) {
      const refreshedCatalog = await loadWorkspaceCatalog();
      setCatalogState(refreshedCatalog);
      setSelectedWorkspaceIds([]);
      setBulkDeleteDialogOpen(false);
      setSuccessMessage(`${result.deletedWorkspaceIds.length} workspaces deleted.`);
    } else {
      setMutationError(result);
      if (result.errorCode === "WORKSPACE_NOT_FOUND") {
        setCatalogState(await loadWorkspaceCatalog());
        setSelectedWorkspaceIds([]);
      }
    }

    setIsMutating(false);
  }

  // Deletes a workspace after browser confirmation.
  async function handleDeleteWorkspace(workspace: WorkspaceSummary): Promise<void> {
    if (!window.confirm(`Delete workspace "${workspace.displayName}"?`)) {
      return;
    }

    setIsMutating(true);
    setMutationError(undefined);
    setSuccessMessage(undefined);

    const result = await deleteWorkspace(workspace.id);
    if ("status" in result && result.status === "error") {
      setMutationError(result);
    } else {
      setCatalogState((current) => ({
        status: "ready",
        workspaces: removeWorkspaceFromCatalog(current.status === "ready" ? current.workspaces : [], workspace.id)
      }));
      setSelectedWorkspaceIds((current) => current.filter((workspaceId) => workspaceId !== workspace.id));
    }

    setIsMutating(false);
  }

  return (
    <AppShell activeRoute="workbench">
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            PersonaMemory Workbench
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Select a durable workspace before importing sources, binding roles, building profiles, chatting, or reading traces.
          </Typography>
        </Stack>

        <Card>
          <CardContent>
            <Box component="form" onSubmit={handleCreateWorkspace}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                <TextField
                  fullWidth
                  label="Workspace name"
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                  }}
                  size="small"
                  value={displayName}
                />
                <Button disabled={isMutating} type="submit" variant="contained">
                  Create Workspace
                </Button>
                <Button disabled={catalogState.status === "loading"} onClick={() => void handleRefresh()} startIcon={<RefreshIcon />} variant="outlined">
                  Refresh
                </Button>
              </Stack>
            </Box>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { xs: "stretch", md: "center" } }}>
              <Typography sx={{ color: "text.secondary", flexGrow: 1, fontWeight: 800 }}>{selectedWorkspaces.length} selected</Typography>
              <Button disabled={readyWorkspaces.length === 0 || isMutating} onClick={handleSelectAllVisibleWorkspaces} variant="outlined">
                Select all
              </Button>
              <Button disabled={selectedWorkspaces.length === 0 || isMutating} onClick={handleClearSelection} variant="outlined">
                Clear selection
              </Button>
              <Button color="error" disabled={selectedWorkspaces.length === 0 || isMutating} onClick={handleOpenBulkDeleteDialog} variant="contained">
                Delete selected
              </Button>
            </Stack>
          </CardContent>
        </Card>

        {mutationError === undefined ? null : <WorkspaceErrorAlert error={mutationError} />}
        {successMessage === undefined ? null : <Alert severity="success">{successMessage}</Alert>}
        {renderCatalogState({
          catalogState,
          isMutating,
          renameDisplayName,
          renameWorkspaceId,
          onCancelRename: handleCancelRename,
          onDeleteWorkspace: handleDeleteWorkspace,
          onRenameDisplayNameChange: setRenameDisplayName,
          onRenameWorkspace: handleRenameWorkspace,
          onStartRename: handleStartRename,
          onToggleWorkspaceSelection: handleToggleWorkspaceSelection,
          selectedWorkspaceIds
        })}
        <BulkDeleteConfirmationDialog
          isMutating={isMutating}
          onCancel={handleCloseBulkDeleteDialog}
          onConfirm={() => void handleConfirmBulkDelete()}
          open={bulkDeleteDialogOpen}
          selectedWorkspaces={selectedWorkspaces}
        />
      </Stack>
    </AppShell>
  );
}

interface RenderCatalogStateInput {
  catalogState: WorkspaceCatalogState;
  isMutating: boolean;
  renameDisplayName: string;
  renameWorkspaceId: string | undefined;
  onCancelRename: () => void;
  onDeleteWorkspace: (workspace: WorkspaceSummary) => Promise<void>;
  onRenameDisplayNameChange: (displayName: string) => void;
  onRenameWorkspace: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  onStartRename: (workspace: WorkspaceSummary) => void;
  onToggleWorkspaceSelection: (workspaceId: string) => void;
  selectedWorkspaceIds: readonly string[];
}

// Renders loading, error, empty, and list states for the workspace catalog.
function renderCatalogState(input: RenderCatalogStateInput): ReactNode {
  if (input.catalogState.status === "loading") {
    return (
      <Card>
        <CardContent>
          <Stack direction="row" spacing={1.2} sx={{ alignItems: "center" }}>
            <CircularProgress size={20} />
            <Typography>Loading workspaces</Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  if (input.catalogState.status === "error") {
    return <WorkspaceErrorAlert error={input.catalogState} />;
  }

  if (input.catalogState.workspaces.length === 0) {
    return (
      <Card>
        <CardContent>
          <Stack spacing={1}>
            <Typography component="h3" variant="h3">
              No workspaces yet
            </Typography>
            <Typography sx={{ color: "text.secondary" }}>Use Create Workspace to start a durable workspace.</Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  return (
    <Grid container spacing={2}>
      {input.catalogState.workspaces.map((workspace) => (
        <Grid key={workspace.id} size={{ xs: 12, lg: 6 }}>
          <WorkspaceCatalogCard workspace={workspace} {...input} />
        </Grid>
      ))}
    </Grid>
  );
}

interface WorkspaceCatalogCardProps extends RenderCatalogStateInput {
  workspace: WorkspaceSummary;
}

// Renders one workspace catalog item with metadata and actions.
function WorkspaceCatalogCard({
  isMutating,
  onCancelRename,
  onDeleteWorkspace,
  onRenameDisplayNameChange,
  onRenameWorkspace,
  onStartRename,
  onToggleWorkspaceSelection,
  renameDisplayName,
  renameWorkspaceId,
  selectedWorkspaceIds,
  workspace
}: WorkspaceCatalogCardProps): ReactNode {
  const isRenaming = renameWorkspaceId === workspace.id;
  const workspaceHref = `/workspaces/${encodeURIComponent(workspace.id)}`;
  const isSelected = selectedWorkspaceIds.includes(workspace.id);

  return (
    <Card data-testid={`workspace-card-${workspace.id}`} sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={1.4}>
          <Box sx={{ alignItems: "flex-start", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
            <Box sx={{ alignItems: "flex-start", display: "flex", flexDirection: "row", gap: 1 }}>
              <Checkbox
                checked={isSelected}
                disabled={isMutating}
                onChange={() => {
                  onToggleWorkspaceSelection(workspace.id);
                }}
                slotProps={{
                  input: {
                    "aria-label": `Select workspace ${workspace.displayName}`
                  }
                }}
                sx={{ mt: -1 }}
              />
              <Box>
                <Typography component="h3" variant="h3">
                  {workspace.displayName}
                </Typography>
                <Typography sx={{ color: "text.secondary", fontSize: "0.82rem", wordBreak: "break-word" }}>{workspace.id}</Typography>
              </Box>
            </Box>
            <Chip label="workspace" size="small" />
          </Box>

          <Stack spacing={0.6}>
            <WorkspaceMetadataRow label="createdAt" value={workspace.createdAt} />
            <WorkspaceMetadataRow label="updatedAt" value={workspace.updatedAt} />
            <WorkspaceMetadataRow label="lastActivityAt" value={workspace.lastActivityAt} />
          </Stack>

          {workspace.counts === undefined ? null : (
            <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 0.8 }}>
              <Chip label={`${workspace.counts.sourceDocumentCount} sources`} size="small" />
              <Chip label={`${workspace.counts.workspaceRoleCount} roles`} size="small" />
              <Chip label={`${workspace.counts.profileBuildRunCount} builds`} size="small" />
              <Chip label={`${workspace.counts.chatSessionCount} chats`} size="small" />
            </Box>
          )}

          {isRenaming ? (
            <Box component="form" onSubmit={onRenameWorkspace}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <TextField
                  fullWidth
                  label="Display name"
                  onChange={(event) => {
                    onRenameDisplayNameChange(event.target.value);
                  }}
                  size="small"
                  value={renameDisplayName}
                />
                <Button disabled={isMutating} type="submit" variant="contained">
                  Save
                </Button>
                <Button disabled={isMutating} onClick={onCancelRename} variant="outlined">
                  Cancel
                </Button>
              </Stack>
            </Box>
          ) : null}

          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <Button LinkComponent={Link} data-testid={`workspace-enter-${workspace.id}`} endIcon={<ArrowForwardIcon />} href={workspaceHref} variant="contained">
              Enter
            </Button>
            <Button
              data-testid={`workspace-rename-${workspace.id}`}
              disabled={isMutating}
              onClick={() => onStartRename(workspace)}
              startIcon={<EditOutlinedIcon />}
              variant="outlined"
            >
              Rename
            </Button>
            <Button
              color="error"
              data-testid={`workspace-delete-${workspace.id}`}
              disabled={isMutating}
              onClick={() => {
                void onDeleteWorkspace(workspace);
              }}
              startIcon={<DeleteOutlineOutlinedIcon />}
              variant="outlined"
            >
              Delete
            </Button>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

interface BulkDeleteConfirmationDialogProps {
  isMutating: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  open: boolean;
  selectedWorkspaces: readonly WorkspaceSummary[];
}

// Renders the confirmed all-or-nothing bulk workspace delete dialog.
export function BulkDeleteConfirmationDialog({
  isMutating,
  onCancel,
  onConfirm,
  open,
  selectedWorkspaces
}: BulkDeleteConfirmationDialogProps): ReactNode {
  return (
    <Dialog fullWidth maxWidth="sm" onClose={isMutating ? undefined : onCancel} open={open}>
      <BulkDeleteConfirmationContent selectedWorkspaces={selectedWorkspaces} />
      <DialogActions>
        <Button disabled={isMutating} onClick={onCancel} variant="outlined">
          Cancel
        </Button>
        <Button color="error" disabled={isMutating || selectedWorkspaces.length === 0} onClick={onConfirm} variant="contained">
          Confirm delete
        </Button>
      </DialogActions>
    </Dialog>
  );
}

interface BulkDeleteConfirmationContentProps {
  selectedWorkspaces: readonly WorkspaceSummary[];
}

// Renders the reusable bulk delete confirmation copy.
export function BulkDeleteConfirmationContent({ selectedWorkspaces }: BulkDeleteConfirmationContentProps): ReactNode {
  const selectedCount = selectedWorkspaces.length;
  const shouldShowNames = selectedCount > 0 && selectedCount <= 5;

  return (
    <>
      <DialogTitle>Delete selected workspaces</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5}>
          <Typography>{selectedCount} workspaces selected.</Typography>
          {shouldShowNames ? (
            <Box component="ul" sx={{ m: 0, pl: 3 }}>
              {selectedWorkspaces.map((workspace) => (
                <Typography component="li" key={workspace.id}>
                  {workspace.displayName}
                </Typography>
              ))}
            </Box>
          ) : null}
          <Alert severity="warning">Deletion removes workspace-scoped product data, including sources, roles, profiles, chats, and traces.</Alert>
        </Stack>
      </DialogContent>
    </>
  );
}

interface WorkspaceMetadataRowProps {
  label: string;
  value: string;
}

// Toggles a workspace id in an immutable selection list.
export function toggleWorkspaceSelection(selectedWorkspaceIds: readonly string[], workspaceId: string): string[] {
  return selectedWorkspaceIds.includes(workspaceId)
    ? selectedWorkspaceIds.filter((selectedWorkspaceId) => selectedWorkspaceId !== workspaceId)
    : [...selectedWorkspaceIds, workspaceId];
}

// Returns all currently visible workspace ids for select-all behavior.
export function selectAllWorkspaceIds(workspaces: readonly WorkspaceSummary[]): string[] {
  return workspaces.map((workspace) => workspace.id);
}

// Resolves selected workspace rows in catalog order.
export function getSelectedWorkspaces(workspaces: readonly WorkspaceSummary[], selectedWorkspaceIds: readonly string[]): WorkspaceSummary[] {
  const selectedWorkspaceIdSet = new Set(selectedWorkspaceIds);

  return workspaces.filter((workspace) => selectedWorkspaceIdSet.has(workspace.id));
}

// Renders one workspace timestamp or id metadata row.
function WorkspaceMetadataRow({ label, value }: WorkspaceMetadataRowProps): ReactNode {
  return (
    <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", sm: "140px minmax(0, 1fr)" } }}>
      <Typography sx={{ color: "text.secondary", fontSize: "0.82rem", fontWeight: 800 }}>{label}</Typography>
      <Typography sx={{ fontSize: "0.86rem", wordBreak: "break-word" }}>{value}</Typography>
    </Box>
  );
}

interface WorkspaceErrorAlertProps {
  error: WorkspaceApiErrorState;
}

// Renders a compact Workspace API error state.
function WorkspaceErrorAlert({ error }: WorkspaceErrorAlertProps): ReactNode {
  return (
    <Alert severity="error">
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>{error.errorCode}</Typography>
        <Typography>{error.message}</Typography>
        {error.statusCode === undefined ? null : <Typography>Status {error.statusCode}</Typography>}
      </Stack>
    </Alert>
  );
}
