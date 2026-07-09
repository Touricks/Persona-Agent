// Client-rendered Workspace Catalog landing page for the PersonaMemory Observatory.

"use client";

import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import FileUploadOutlinedIcon from "@mui/icons-material/FileUploadOutlined";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography
} from "@mui/material";
import type { TFunction } from "i18next";
import Link from "next/link";
import type { FormEvent, MouseEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import { Trans } from "react-i18next";
import { workspaceDisplayNameMaxLength, type WorkspaceSummary } from "@persona-memory/contracts";

import { useTranslation } from "../i18n/config";
import { AppShell } from "../shell/AppShell";
import { ImportWorkspaceDialog } from "../transfer/ImportWorkspaceDialog";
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
  const { t } = useTranslation("workbench");
  const [catalogState, setCatalogState] = useState<WorkspaceCatalogState>(initialState ?? { status: "loading" });
  const [displayName, setDisplayName] = useState("");
  const [renameWorkspaceId, setRenameWorkspaceId] = useState<string | undefined>(undefined);
  const [renameDisplayName, setRenameDisplayName] = useState("");
  const [mutationError, setMutationError] = useState<WorkspaceApiErrorState | undefined>(undefined);
  const [successMessage, setSuccessMessage] = useState<string | undefined>(undefined);
  const [isMutating, setIsMutating] = useState(false);
  const [selectedWorkspaceIds, setSelectedWorkspaceIds] = useState<string[]>([]);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);
  const [deleteWorkspaceTarget, setDeleteWorkspaceTarget] = useState<WorkspaceSummary | undefined>(undefined);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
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

  // Opens the create workspace dialog.
  function handleOpenCreateDialog(): void {
    setCreateDialogOpen(true);
    setMutationError(undefined);
    setSuccessMessage(undefined);
  }

  // Closes the create workspace dialog.
  function handleCloseCreateDialog(): void {
    if (!isMutating) {
      setCreateDialogOpen(false);
      setDisplayName("");
    }
  }

  // Creates a workspace from the landing dialog.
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
      setCreateDialogOpen(false);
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

  // Toggles Workbench bulk selection mode.
  function handleToggleSelectMode(): void {
    setSelectMode((current) => {
      if (current) {
        setSelectedWorkspaceIds([]);
      }

      return !current;
    });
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
      setSelectMode(false);
      setSuccessMessage(t("success.workspacesDeleted", { count: result.deletedWorkspaceIds.length }));
    } else {
      setMutationError(result);
      if (result.errorCode === "WORKSPACE_NOT_FOUND") {
        setCatalogState(await loadWorkspaceCatalog());
        setSelectedWorkspaceIds([]);
      }
    }

    setIsMutating(false);
  }

  // Opens the single-workspace delete confirmation dialog.
  function handleOpenDeleteWorkspaceDialog(workspace: WorkspaceSummary): void {
    setDeleteWorkspaceTarget(workspace);
    setMutationError(undefined);
  }

  // Closes the single-workspace delete confirmation dialog.
  function handleCloseDeleteWorkspaceDialog(): void {
    if (!isMutating) {
      setDeleteWorkspaceTarget(undefined);
    }
  }

  // Deletes the selected workspace through the Product API after confirmation.
  async function handleConfirmDeleteWorkspace(): Promise<void> {
    if (deleteWorkspaceTarget === undefined) {
      return;
    }

    setIsMutating(true);
    setMutationError(undefined);
    setSuccessMessage(undefined);

    const result = await deleteWorkspace(deleteWorkspaceTarget.id);
    if ("status" in result && result.status === "error") {
      setMutationError(result);
    } else {
      setCatalogState((current) => ({
        status: "ready",
        workspaces: removeWorkspaceFromCatalog(current.status === "ready" ? current.workspaces : [], deleteWorkspaceTarget.id)
      }));
      setSelectedWorkspaceIds((current) => current.filter((workspaceId) => workspaceId !== deleteWorkspaceTarget.id));
      setDeleteWorkspaceTarget(undefined);
    }

    setIsMutating(false);
  }

  return (
    <AppShell activeRoute="workbench">
      <Box sx={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, overflow: "hidden", px: { xs: 2.5, sm: 4, lg: 8 }, py: { xs: 3, md: 7 } }}>
        <Stack spacing={3.4} sx={{ flex: 1, minHeight: 0 }}>
          <Box
            sx={{
              alignItems: { xs: "flex-start", md: "flex-end" },
              display: "flex",
              flexDirection: { xs: "column", md: "row" },
              gap: { xs: 2, md: 4 },
              justifyContent: "space-between",
              mt: { xs: 0.4, md: 0.6 }
            }}
          >
            <Stack spacing={0.8}>
              <Typography component="h1" sx={{ fontSize: { xs: "2rem", md: "32px" }, maxWidth: 680 }} variant="h1">
                {t("heading.title")}
              </Typography>
              <Typography sx={{ color: "text.secondary", fontSize: "14px", lineHeight: 1.48, maxWidth: 560 }}>
                {t("heading.subtitle")}
              </Typography>
            </Stack>
            <Stack
              direction="row"
              spacing={1.2}
              sx={{
                flexWrap: "wrap",
                justifyContent: { xs: "flex-start", md: "flex-end" },
                rowGap: 1,
                width: { xs: "100%", md: "auto" },
                "& .MuiButton-root": { whiteSpace: "nowrap" }
              }}
              useFlexGap
            >
              <Button
                disabled={readyWorkspaces.length === 0 || catalogState.status === "loading"}
                onClick={handleToggleSelectMode}
                variant={selectMode ? "contained" : "outlined"}
              >
                {selectMode ? t("actions.done") : t("actions.select")}
              </Button>
              <Button
                data-testid="workbench-import-workspace"
                onClick={() => {
                  setImportDialogOpen(true);
                  setMutationError(undefined);
                  setSuccessMessage(undefined);
                }}
                startIcon={<FileUploadOutlinedIcon />}
                variant="outlined"
              >
                {t("actions.importFromFile")}
              </Button>
              <Button onClick={handleOpenCreateDialog} startIcon={<AddIcon />} variant="contained">
                {t("actions.newWorkspace")}
              </Button>
            </Stack>
          </Box>

          {mutationError === undefined ? null : <WorkspaceErrorAlert error={mutationError} />}
          {successMessage === undefined ? null : <Alert severity="success">{successMessage}</Alert>}
          <Box data-testid="workbench-catalog-scroll" sx={{ flex: 1, minHeight: 0, overflowY: "auto", pr: 0.5 }}>
            {renderCatalogState({
              t,
              catalogState,
              isMutating,
              renameDisplayName,
              renameWorkspaceId,
              onCancelRename: handleCancelRename,
              onDeleteWorkspace: handleOpenDeleteWorkspaceDialog,
              onRenameDisplayNameChange: setRenameDisplayName,
              onRenameWorkspace: handleRenameWorkspace,
              onStartRename: handleStartRename,
              onToggleWorkspaceSelection: handleToggleWorkspaceSelection,
              selectMode,
              selectedWorkspaceIds
            })}
          </Box>
        </Stack>
        {selectMode ? (
          <BulkSelectionBar
            isMutating={isMutating}
            onClearSelection={handleClearSelection}
            onDeleteSelected={handleOpenBulkDeleteDialog}
            onSelectAll={handleSelectAllVisibleWorkspaces}
            readyCount={readyWorkspaces.length}
            selectedCount={selectedWorkspaces.length}
          />
        ) : null}
        <CreateWorkspaceDialog
          displayName={displayName}
          isMutating={isMutating}
          onCancel={handleCloseCreateDialog}
          onChange={setDisplayName}
          onSubmit={handleCreateWorkspace}
          open={createDialogOpen}
        />
        <ImportWorkspaceDialog
          onCancel={() => {
            setImportDialogOpen(false);
          }}
          onImported={(workspaceId) => {
            setImportDialogOpen(false);
            // Full navigation into the restored workspace (this page holds no router context in tests).
            window.location.assign(`/workspaces/${encodeURIComponent(workspaceId)}`);
          }}
          open={importDialogOpen}
        />
        <DeleteWorkspaceConfirmationDialog
          isMutating={isMutating}
          onCancel={handleCloseDeleteWorkspaceDialog}
          onConfirm={() => void handleConfirmDeleteWorkspace()}
          workspace={deleteWorkspaceTarget}
        />
        <BulkDeleteConfirmationDialog
          isMutating={isMutating}
          onCancel={handleCloseBulkDeleteDialog}
          onConfirm={() => void handleConfirmBulkDelete()}
          open={bulkDeleteDialogOpen}
          selectedWorkspaces={selectedWorkspaces}
        />
      </Box>
    </AppShell>
  );
}

interface RenderCatalogStateInput {
  t: TFunction<"workbench">;
  catalogState: WorkspaceCatalogState;
  isMutating: boolean;
  renameDisplayName: string;
  renameWorkspaceId: string | undefined;
  onCancelRename: () => void;
  onDeleteWorkspace: (workspace: WorkspaceSummary) => void;
  onRenameDisplayNameChange: (displayName: string) => void;
  onRenameWorkspace: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  onStartRename: (workspace: WorkspaceSummary) => void;
  onToggleWorkspaceSelection: (workspaceId: string) => void;
  selectMode: boolean;
  selectedWorkspaceIds: readonly string[];
}

// Renders loading, error, empty, and list states for the workspace catalog.
function renderCatalogState(input: RenderCatalogStateInput): ReactNode {
  if (input.catalogState.status === "loading") {
    return (
      <Box sx={{ display: "grid", gap: 2.75, gridTemplateColumns: "repeat(auto-fill, minmax(280px, 302px))" }}>
        {[0, 1, 2].map((index) => (
          <Box key={index} sx={{ ...glassPanelSx, minHeight: 190, opacity: 0.68, overflow: "hidden", position: "relative" }}>
            <CircularProgress size={22} sx={{ left: 24, position: "absolute", top: 24 }} />
            <Box
              sx={{
                background: "linear-gradient(100deg, transparent 30%, rgba(255, 255, 255, 0.06) 50%, transparent 70%)",
                inset: 0,
                position: "absolute"
              }}
            />
          </Box>
        ))}
      </Box>
    );
  }

  if (input.catalogState.status === "error") {
    return <WorkspaceErrorAlert error={input.catalogState} />;
  }

  if (input.catalogState.workspaces.length === 0) {
    return (
      <Box sx={{ maxWidth: 480, mx: "auto", py: { xs: 4, md: 7 }, textAlign: "center" }}>
        <Stack spacing={1.1}>
          <Typography component="h2" variant="h2">
            {input.t("empty.title")}
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>
            {input.t("empty.body")}
          </Typography>
        </Stack>
      </Box>
    );
  }

  return (
    <Box sx={{ display: "grid", gap: 2.75, gridTemplateColumns: "repeat(auto-fill, minmax(280px, 302px))" }}>
      {input.catalogState.workspaces.map((workspace) => (
        <WorkspaceCatalogCard key={workspace.id} workspace={workspace} {...input} />
      ))}
      {input.catalogState.workspaces.length === 1 ? <ConstellationGuidePanel /> : null}
    </Box>
  );
}

interface WorkspaceCatalogCardProps extends RenderCatalogStateInput {
  workspace: WorkspaceSummary;
}

// Renders one workspace catalog item with metadata and actions.
function WorkspaceCatalogCard({
  t,
  isMutating,
  onCancelRename,
  onDeleteWorkspace,
  onRenameDisplayNameChange,
  onRenameWorkspace,
  onStartRename,
  onToggleWorkspaceSelection,
  renameDisplayName,
  renameWorkspaceId,
  selectMode,
  selectedWorkspaceIds,
  workspace
}: WorkspaceCatalogCardProps): ReactNode {
  const isRenaming = renameWorkspaceId === workspace.id;
  const workspaceHref = `/workspaces/${encodeURIComponent(workspace.id)}`;
  const isSelected = selectedWorkspaceIds.includes(workspace.id);
  const sourceCount = formatOptionalWorkspaceCount(t, workspace.counts?.sourceDocumentCount, "source");
  const personaCount = formatOptionalWorkspaceCount(t, workspace.counts?.targetRoleCount, "persona");
  const chatCount = formatOptionalWorkspaceCount(t, workspace.counts?.chatSessionCount, "chat");
  const activeProfileLabel = formatActiveProfileCommitLabel(t, workspace.activeProfile);
  const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | null>(null);
  const isMenuOpen = menuAnchorEl !== null;

  // Opens the overflow action menu without triggering the card entry action.
  function handleOpenWorkspaceMenu(event: MouseEvent<HTMLButtonElement>): void {
    event.preventDefault();
    event.stopPropagation();
    setMenuAnchorEl(event.currentTarget);
  }

  // Closes the overflow action menu.
  function handleCloseWorkspaceMenu(): void {
    setMenuAnchorEl(null);
  }

  // Starts rename from the overflow menu.
  function handleRenameFromMenu(): void {
    handleCloseWorkspaceMenu();
    onStartRename(workspace);
  }

  // Opens delete confirmation from the overflow menu.
  function handleDeleteFromMenu(): void {
    handleCloseWorkspaceMenu();
    void onDeleteWorkspace(workspace);
  }

  const workspaceActionMenu =
    selectMode || isRenaming ? null : (
      <>
        <Tooltip title={t("card.actionsTooltip")}>
          <IconButton
            aria-controls={isMenuOpen ? `workspace-menu-${workspace.id}` : undefined}
            aria-expanded={isMenuOpen ? "true" : undefined}
            aria-haspopup="menu"
            aria-label={t("card.actionsAriaLabel", { name: workspace.displayName })}
            data-testid={`workspace-actions-${workspace.id}`}
            disabled={isMutating}
            onClick={handleOpenWorkspaceMenu}
            size="small"
            sx={{
              color: "text.secondary",
              flexShrink: 0,
              height: 30,
              position: "relative",
              pointerEvents: "auto",
              width: 30,
              zIndex: 4,
              "&:hover": {
                bgcolor: "rgba(255, 255, 255, 0.06)",
                color: "text.primary"
              }
            }}
          >
            <MoreVertIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Menu
          anchorEl={menuAnchorEl}
          anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
          id={`workspace-menu-${workspace.id}`}
          onClose={handleCloseWorkspaceMenu}
          open={isMenuOpen}
          slotProps={{
            paper: {
              sx: {
                bgcolor: "rgba(12, 16, 32, 0.96)",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                borderRadius: 2,
                boxShadow: "0 18px 42px rgba(0, 0, 0, 0.45)",
                minWidth: 144
              }
            }
          }}
          transformOrigin={{ horizontal: "right", vertical: "top" }}
        >
          <MenuItem data-testid={`workspace-menu-rename-${workspace.id}`} disabled={isMutating} onClick={handleRenameFromMenu} sx={{ fontWeight: 800 }}>
            <EditOutlinedIcon fontSize="small" sx={{ mr: 1.2 }} />
            {t("card.rename")}
          </MenuItem>
          <MenuItem
            data-testid={`workspace-menu-delete-${workspace.id}`}
            disabled={isMutating}
            onClick={handleDeleteFromMenu}
            sx={{ color: "#ff6b6b", fontWeight: 800 }}
          >
            <DeleteOutlineOutlinedIcon fontSize="small" sx={{ mr: 1.2 }} />
            {t("card.delete")}
          </MenuItem>
        </Menu>
      </>
    );

  const cardBody = (
    <Stack spacing={1.55} sx={{ minHeight: "100%" }}>
      <Box
        sx={{
          alignItems: "start",
          display: "grid",
          gap: 1.8,
          gridTemplateColumns: workspaceActionMenu === null ? "auto minmax(0, 1fr)" : "auto minmax(0, 1fr) auto"
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          {selectMode ? (
            <Checkbox
              checked={isSelected}
              disabled={isMutating}
              onChange={() => {
                onToggleWorkspaceSelection(workspace.id);
              }}
              onClick={(event) => {
                event.stopPropagation();
              }}
              slotProps={{
                input: {
                  "aria-label": t("card.selectAriaLabel", { name: workspace.displayName })
                }
              }}
              sx={{
                bgcolor: isSelected ? "rgba(45, 212, 191, 0.92)" : "rgba(255, 255, 255, 0.05)",
                border: "1px solid rgba(255, 255, 255, 0.25)",
                borderRadius: 1.4,
                color: "#05070f",
                left: 14,
                p: 0.25,
                position: "absolute",
                top: 14,
                zIndex: 2,
                "&.Mui-checked": { color: "#05070f" }
              }}
            />
          ) : null}
          <WorkspaceEmblem name={workspace.displayName} />
        </Box>
        <Box sx={{ minWidth: 0, pt: 0.65 }}>
          <Typography component="h3" noWrap variant="h3">
            {workspace.displayName}
          </Typography>
          <Typography data-testid={`workspace-active-profile-${workspace.id}`} noWrap sx={{ color: "text.secondary", fontSize: "0.76rem", mt: 0.45 }}>
            {activeProfileLabel}
          </Typography>
        </Box>
        {workspaceActionMenu === null ? null : <Box sx={{ alignSelf: "start", justifySelf: "end", mt: 0.45 }}>{workspaceActionMenu}</Box>}
      </Box>

      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.9 }}>
        <Chip label={sourceCount} size="small" sx={{ bgcolor: "rgba(45, 212, 191, 0.14)", color: "#5eead4" }} />
        <Chip label={personaCount} size="small" sx={{ bgcolor: "rgba(168, 85, 247, 0.18)", color: "#d8b4fe" }} />
        <Chip label={chatCount} size="small" sx={{ bgcolor: "rgba(34, 197, 94, 0.13)", color: "#86efac" }} />
      </Box>

      <Box sx={{ borderTop: "1px solid rgba(255, 255, 255, 0.09)", display: "flex", flexWrap: "wrap", gap: 1.5, justifyContent: "space-between", pt: 1.3 }}>
        <Typography sx={{ color: "text.secondary", fontSize: "0.74rem" }}>{t("card.created", { date: formatDisplayDate(t, workspace.createdAt) })}</Typography>
        <Typography sx={{ color: "text.secondary", fontSize: "0.74rem" }}>{t("card.edited", { date: formatDisplayDate(t, workspace.updatedAt) })}</Typography>
      </Box>
    </Stack>
  );

  return (
    <Box
      data-testid={`workspace-card-${workspace.id}`}
      sx={{
        ...glassPanelSx,
        borderColor: isSelected ? "rgba(45, 212, 191, 0.65)" : "rgba(34, 211, 238, 0.20)",
        boxShadow: isSelected ? "0 0 0 1px rgba(45, 212, 191, 0.25), 0 24px 60px rgba(0, 0, 0, 0.36)" : glassPanelSx.boxShadow,
        minHeight: 174,
        overflow: "hidden",
        position: "relative",
        transition: "transform 160ms ease, border-color 160ms ease, box-shadow 160ms ease",
        "&:hover": {
          borderColor: "rgba(45, 212, 191, 0.38)",
          boxShadow: "0 0 28px rgba(20, 184, 166, 0.18), 0 18px 46px rgba(0, 0, 0, 0.36)",
          transform: "translateY(-3px)"
        }
      }}
    >
      {isRenaming ? (
        <Stack spacing={1.55} sx={{ minHeight: "100%" }}>
          {cardBody}
          <Box component="form" onSubmit={onRenameWorkspace}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              <TextField
                fullWidth
                helperText={`${renameDisplayName.trim().length}/${workspaceDisplayNameMaxLength}`}
                label={t("card.displayNameLabel")}
                onChange={(event) => {
                  onRenameDisplayNameChange(event.target.value);
                }}
                size="small"
                slotProps={{ htmlInput: { maxLength: workspaceDisplayNameMaxLength } }}
                value={renameDisplayName}
              />
              <Button
                disabled={isMutating || renameDisplayName.trim().length === 0 || renameDisplayName.trim().length > workspaceDisplayNameMaxLength}
                type="submit"
                variant="contained"
              >
                {t("card.save")}
              </Button>
              <Button disabled={isMutating} onClick={onCancelRename} variant="outlined">
                {t("card.cancel")}
              </Button>
            </Stack>
          </Box>
        </Stack>
      ) : selectMode ? (
        <Box
          aria-disabled={isMutating ? "true" : undefined}
          data-testid={`workspace-card-action-${workspace.id}`}
          onClick={() => {
            if (isMutating) {
              return;
            }

            onToggleWorkspaceSelection(workspace.id);
          }}
          onKeyDown={(event) => {
            if (isMutating || (event.key !== "Enter" && event.key !== " ")) {
              return;
            }

            event.preventDefault();
            onToggleWorkspaceSelection(workspace.id);
          }}
          role="button"
          sx={workspaceCardActionSx}
          tabIndex={isMutating ? -1 : 0}
        >
          {cardBody}
        </Box>
      ) : (
        <>
          <Box
            aria-label={t("card.openAriaLabel", { name: workspace.displayName })}
            component={Link}
            data-testid={`workspace-card-action-${workspace.id}`}
            href={workspaceHref}
            sx={{ ...workspaceCardActionSx, inset: 0, position: "absolute", zIndex: 1 }}
          />
          <Box sx={{ pointerEvents: "none", position: "relative", zIndex: 2 }}>{cardBody}</Box>
        </>
      )}
    </Box>
  );
}

// Renders a visual-only guide so one-workspace catalogs keep the Observatory constellation rhythm.
function ConstellationGuidePanel(): ReactNode {
  const { t } = useTranslation("workbench");

  return (
    <Box
      aria-label={t("guide.ariaLabel")}
      sx={{
        ...glassPanelSx,
        alignItems: "center",
        borderColor: "rgba(255, 255, 255, 0.10)",
        boxShadow: "none",
        display: "flex",
        minHeight: 190,
        overflow: "hidden",
        position: "relative"
      }}
    >
      <Box
        aria-hidden="true"
        sx={{
          border: "1px solid rgba(45, 212, 191, 0.14)",
          borderRadius: "50%",
          height: 124,
          left: "50%",
          position: "absolute",
          top: "50%",
          transform: "translate(-50%, -50%)",
          width: 124
        }}
      />
      <Box
        aria-hidden="true"
        sx={{
          border: "1px solid rgba(168, 85, 247, 0.12)",
          borderRadius: "50%",
          height: 188,
          left: "50%",
          position: "absolute",
          top: "50%",
          transform: "translate(-50%, -50%)",
          width: 188
        }}
      />
      <Stack spacing={1} sx={{ position: "relative", textAlign: "center", width: "100%" }}>
        <Typography component="h3" variant="h3">
          {t("guide.title")}
        </Typography>
        <Typography sx={{ color: "text.secondary", lineHeight: 1.55 }}>
          {t("guide.body")}
        </Typography>
      </Stack>
    </Box>
  );
}

// Formats optional API counts without turning absent counts into product claims.
function formatOptionalWorkspaceCount(
  t: TFunction<"workbench">,
  count: number | undefined,
  type: "source" | "persona" | "chat"
): string {
  if (count === undefined) {
    if (type === "source") {
      return t("count.sourceUnknown");
    }
    if (type === "persona") {
      return t("count.personaUnknown");
    }

    return t("count.chatUnknown");
  }

  if (type === "source") {
    return count === 1 ? t("count.sourceSingular", { count }) : t("count.sourcePlural", { count });
  }
  if (type === "persona") {
    return count === 1 ? t("count.personaSingular", { count }) : t("count.personaPlural", { count });
  }

  return count === 1 ? t("count.chatSingular", { count }) : t("count.chatPlural", { count });
}

// Formats the catalog subtitle from API-owned active PersonaHead state.
function formatActiveProfileCommitLabel(t: TFunction<"workbench">, activeProfile: WorkspaceSummary["activeProfile"]): string {
  if (activeProfile === undefined) {
    return t("profile.none");
  }

  return t("profile.commit", { number: activeProfile.commitNumber });
}

interface CreateWorkspaceDialogProps {
  displayName: string;
  isMutating: boolean;
  onCancel: () => void;
  onChange: (displayName: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  open: boolean;
}

// Renders the create workspace dialog backed by the Product API create route.
function CreateWorkspaceDialog({ displayName, isMutating, onCancel, onChange, onSubmit, open }: CreateWorkspaceDialogProps): ReactNode {
  const { t } = useTranslation("workbench");

  return (
    <Dialog fullWidth maxWidth="xs" onClose={isMutating ? undefined : onCancel} open={open}>
      <Box component="form" onSubmit={onSubmit}>
        <DialogTitle>{t("createDialog.title")}</DialogTitle>
        <DialogContent>
          <Stack spacing={1.4}>
            <Typography sx={{ color: "text.secondary" }}>{t("createDialog.description")}</Typography>
            <TextField
              autoFocus
              fullWidth
              helperText={`${displayName.trim().length}/${workspaceDisplayNameMaxLength}`}
              label={t("createDialog.nameLabel")}
              onChange={(event) => {
                onChange(event.target.value);
              }}
              size="small"
              slotProps={{ htmlInput: { maxLength: workspaceDisplayNameMaxLength } }}
              value={displayName}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={isMutating} onClick={onCancel} variant="outlined">
            {t("createDialog.cancel")}
          </Button>
          <Button
            disabled={isMutating || displayName.trim().length === 0 || displayName.trim().length > workspaceDisplayNameMaxLength}
            type="submit"
            variant="contained"
          >
            {t("createDialog.create")}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

interface BulkSelectionBarProps {
  isMutating: boolean;
  onClearSelection: () => void;
  onDeleteSelected: () => void;
  onSelectAll: () => void;
  readyCount: number;
  selectedCount: number;
}

// Renders the floating Workbench bulk selection command bar.
function BulkSelectionBar({ isMutating, onClearSelection, onDeleteSelected, onSelectAll, readyCount, selectedCount }: BulkSelectionBarProps): ReactNode {
  const { t } = useTranslation("workbench");

  return (
    <Box
      sx={{
        alignItems: "center",
        bgcolor: "rgba(9, 11, 24, 0.90)",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        borderRadius: 999,
        bottom: 24,
        boxShadow: "0 24px 60px rgba(0, 0, 0, 0.42)",
        display: "flex",
        flexWrap: "wrap",
        gap: 1,
        left: "50%",
        px: 2,
        py: 1.1,
        position: "fixed",
        transform: "translateX(-50%)",
        zIndex: 8
      }}
    >
      <Typography sx={{ color: "text.secondary", fontWeight: 800 }}>{t("bulkBar.selectedCount", { count: selectedCount })}</Typography>
      <Button disabled={readyCount === 0 || isMutating} onClick={onSelectAll} size="small" variant="outlined">
        {t("bulkBar.selectAll")}
      </Button>
      <Button disabled={selectedCount === 0 || isMutating} onClick={onClearSelection} size="small" variant="outlined">
        {t("bulkBar.clearSelection")}
      </Button>
      <Button color="error" disabled={selectedCount === 0 || isMutating} onClick={onDeleteSelected} size="small" variant="contained">
        {t("bulkBar.deleteSelected")}
      </Button>
    </Box>
  );
}

interface BulkDeleteConfirmationDialogProps {
  isMutating: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  open: boolean;
  selectedWorkspaces: readonly WorkspaceSummary[];
}

interface DeleteWorkspaceConfirmationDialogProps {
  isMutating: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  workspace: WorkspaceSummary | undefined;
}

// Renders the confirmed single-workspace delete dialog.
function DeleteWorkspaceConfirmationDialog({ isMutating, onCancel, onConfirm, workspace }: DeleteWorkspaceConfirmationDialogProps): ReactNode {
  const { t } = useTranslation("workbench");

  return (
    <Dialog fullWidth maxWidth="sm" onClose={isMutating ? undefined : onCancel} open={workspace !== undefined}>
      {workspace === undefined ? null : <DeleteWorkspaceConfirmationContent workspace={workspace} />}
      <DialogActions>
        <Button disabled={isMutating} onClick={onCancel} variant="outlined">
          {t("deleteDialog.cancel")}
        </Button>
        <Button color="error" disabled={isMutating || workspace === undefined} onClick={onConfirm} variant="contained">
          {t("deleteDialog.confirm")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

interface DeleteWorkspaceConfirmationContentProps {
  workspace: WorkspaceSummary;
}

// Renders single-workspace delete confirmation copy without raw identifiers.
export function DeleteWorkspaceConfirmationContent({ workspace }: DeleteWorkspaceConfirmationContentProps): ReactNode {
  const { t } = useTranslation("workbench");

  return (
    <>
      <DialogTitle>{t("deleteDialog.title")}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5}>
          <Typography>
            <Trans components={{ strong: <strong /> }} i18nKey="deleteDialog.confirmName" t={t} values={{ name: workspace.displayName }} />
          </Typography>
          <Alert severity="warning">{t("deleteDialog.warning")}</Alert>
        </Stack>
      </DialogContent>
    </>
  );
}

// Renders the confirmed all-or-nothing bulk workspace delete dialog.
export function BulkDeleteConfirmationDialog({
  isMutating,
  onCancel,
  onConfirm,
  open,
  selectedWorkspaces
}: BulkDeleteConfirmationDialogProps): ReactNode {
  const { t } = useTranslation("workbench");

  return (
    <Dialog fullWidth maxWidth="sm" onClose={isMutating ? undefined : onCancel} open={open}>
      <BulkDeleteConfirmationContent selectedWorkspaces={selectedWorkspaces} />
      <DialogActions>
        <Button disabled={isMutating} onClick={onCancel} variant="outlined">
          {t("deleteDialog.cancel")}
        </Button>
        <Button color="error" disabled={isMutating || selectedWorkspaces.length === 0} onClick={onConfirm} variant="contained">
          {t("deleteDialog.confirm")}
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
  const { t } = useTranslation("workbench");
  const selectedCount = selectedWorkspaces.length;
  const shouldShowNames = selectedCount > 0 && selectedCount <= 5;

  return (
    <>
      <DialogTitle>{t("bulkDeleteDialog.title")}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5}>
          <Typography>{t("bulkDeleteDialog.selectedCount", { count: selectedCount })}</Typography>
          {shouldShowNames ? (
            <Box component="ul" sx={{ m: 0, pl: 3 }}>
              {selectedWorkspaces.map((workspace) => (
                <Typography component="li" key={workspace.id}>
                  {workspace.displayName}
                </Typography>
              ))}
            </Box>
          ) : null}
          <Alert severity="warning">{t("deleteDialog.warning")}</Alert>
        </Stack>
      </DialogContent>
    </>
  );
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

interface WorkspaceErrorAlertProps {
  error: WorkspaceApiErrorState;
}

// Renders a compact Workspace API error state.
function WorkspaceErrorAlert({ error }: WorkspaceErrorAlertProps): ReactNode {
  const { t } = useTranslation("workbench");

  return (
    <Alert severity="error">
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>{error.errorCode}</Typography>
        <Typography>{error.message}</Typography>
        {error.statusCode === undefined ? null : <Typography>{t("error.status", { statusCode: error.statusCode })}</Typography>}
      </Stack>
    </Alert>
  );
}

// Renders the orbital workspace emblem from durable display name only.
function WorkspaceEmblem({ name }: { name: string }): ReactNode {
  return (
    <Box sx={{ flexShrink: 0, height: 54, position: "relative", width: 54 }}>
      <Box
        sx={{
          background: "rgba(34, 211, 238, 0.55)",
          borderRadius: "50%",
          boxShadow: "0 0 10px rgba(103, 232, 249, 0.65)",
          height: 7,
          position: "absolute",
          right: 6,
          top: 0,
          width: 7
        }}
      />
      <Box
        sx={{
          background: "rgba(217, 70, 239, 0.75)",
          borderRadius: "50%",
          boxShadow: "0 0 9px rgba(217, 70, 239, 0.65)",
          bottom: 8,
          height: 6,
          left: 1,
          position: "absolute",
          width: 6
        }}
      />
      <Box
        sx={{
          alignItems: "center",
          background: "radial-gradient(circle at 35% 35%, #2dd4bf, #0f766e)",
          borderRadius: "50%",
          color: "#05070f",
          display: "flex",
          fontSize: "0.78rem",
          fontWeight: 900,
          height: 46,
          justifyContent: "center",
          left: 4,
          position: "absolute",
          top: 5,
          width: 46
        }}
      >
        {workspaceInitials(name)}
      </Box>
    </Box>
  );
}

// Returns stable initials for visual workspace identity only.
function workspaceInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials = words.length >= 2 ? `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}` : name.slice(0, 2);

  return initials.toUpperCase() || "PM";
}

// Formats ISO timestamps as stable UTC display dates.
function formatDisplayDate(t: TFunction<"workbench">, value: string): string {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    return t("card.dateUnknown");
  }

  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    year: "numeric"
  }).format(new Date(timestamp));
}

const glassPanelSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(34, 211, 238, 0.20)",
  borderRadius: 3,
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.34)",
  p: 2.7
} as const;

const workspaceCardActionSx = {
  background: "transparent",
  border: 0,
  color: "inherit",
  cursor: "pointer",
  display: "block",
  font: "inherit",
  height: "100%",
  m: 0,
  p: 0,
  textAlign: "left",
  textDecoration: "none",
  width: "100%",
  "&[aria-disabled='true']": {
    cursor: "not-allowed"
  },
  "&:focus-visible": {
    outline: "2px solid rgba(34, 211, 238, 0.78)",
    outlineOffset: 4
  }
} as const;
