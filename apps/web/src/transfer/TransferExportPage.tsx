// Transfer Export page: workspace-level export card plus the exportable-person list (roles with an
// active PersonaDocument), both gated by the shared privacy dialog; download is a programmatic
// blob with a client-computed filename (ADR-020 Q10, frontend decisions #5/#6 and §2).

"use client";

import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Stack,
  Typography
} from "@mui/material";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import type { ProfilePreviewTargetRole } from "@persona-memory/contracts";

import { useTranslation } from "../i18n/config";
import { AppShell } from "../shell/AppShell";
import { loadProfilePreview, type ProfilePreviewViewState } from "../profile/profile-preview-client";
import { loadWorkspace, type WorkspaceDetailState } from "../workspaces/workspace-client";
import {
  buildTransferFileName,
  downloadTransferPackage,
  exportTransferPackage,
  type TransferApiErrorState
} from "./transfer-client";
import { TransferPrivacyDialog } from "./TransferPrivacyDialog";

interface TransferExportPageProps {
  workspaceId: string;
}

interface PendingExport {
  kind: "workspace" | "person";
  subjectName: string;
  roleId?: string;
}

// Renders the Transfer Export surface for one workspace.
export function TransferExportPage({ workspaceId }: TransferExportPageProps): ReactNode {
  const { t } = useTranslation("transfer");
  const [previewState, setPreviewState] = useState<ProfilePreviewViewState>({ status: "loading" });
  const [workspaceState, setWorkspaceState] = useState<WorkspaceDetailState>({ status: "loading" });
  const [pendingExport, setPendingExport] = useState<PendingExport | undefined>(undefined);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<TransferApiErrorState | undefined>(undefined);
  const [successMessage, setSuccessMessage] = useState<string | undefined>(undefined);

  useEffect(() => {
    let isActive = true;

    // Loads the exportable-person list and the workspace name for filename computation.
    async function loadState(): Promise<void> {
      const [nextPreview, nextWorkspace] = await Promise.all([loadProfilePreview(workspaceId), loadWorkspace(workspaceId)]);
      if (isActive) {
        setPreviewState(nextPreview);
        setWorkspaceState(nextWorkspace);
      }
    }

    void loadState();

    return () => {
      isActive = false;
    };
  }, [workspaceId]);

  const exportableRoles: ProfilePreviewTargetRole[] =
    previewState.status === "ready" ? previewState.preview.targetRoles.filter((role) => role.hasActivePersonaDocument) : [];
  const workspaceName = workspaceState.status === "ready" ? workspaceState.workspace.displayName : workspaceId;

  // Runs the confirmed export: fetch pure JSON package → blob download with a local filename.
  async function handleConfirmExport(): Promise<void> {
    if (pendingExport === undefined) {
      return;
    }
    setIsExporting(true);
    setExportError(undefined);
    setSuccessMessage(undefined);

    const result = await exportTransferPackage(workspaceId, pendingExport.roleId);
    if (result.status === "error") {
      setExportError(result);
      setIsExporting(false);
      setPendingExport(undefined);
      return;
    }

    const fileName = buildTransferFileName(pendingExport.subjectName, pendingExport.kind);
    downloadTransferPackage(result.pkg, fileName);
    setSuccessMessage(t("export.success", { fileName, count: result.pkg.documents.length }));
    setIsExporting(false);
    setPendingExport(undefined);
  }

  return (
    <AppShell activeRoute="transferExport" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.8}>
          <Typography component="h2" variant="h1">
            {t("common:nav.transferExport")}
          </Typography>
          <Typography sx={{ color: "text.secondary", fontSize: 14 }}>{t("export.subtitle")}</Typography>
        </Stack>

        {exportError === undefined ? null : (
          <Alert severity="error" data-testid="transfer-export-error">
            {t("import.upload.codeDetail", { code: exportError.errorCode, message: exportError.message })}
          </Alert>
        )}
        {successMessage === undefined ? null : (
          <Alert severity="success" data-testid="transfer-export-success">
            {successMessage}
          </Alert>
        )}

        <Card data-testid="transfer-export-workspace-card">
          <CardContent>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
              <Stack spacing={0.5}>
                <Typography sx={{ fontWeight: 600 }}>{t("export.workspaceCardTitle")}</Typography>
                <Typography sx={{ color: "text.secondary", fontSize: 13.5 }}>{t("export.workspaceCardHint")}</Typography>
              </Stack>
              <Button
                data-testid="transfer-export-workspace-button"
                disabled={isExporting || previewState.status === "loading"}
                onClick={() => {
                  setPendingExport({ kind: "workspace", subjectName: workspaceName });
                }}
                startIcon={<FileDownloadOutlinedIcon />}
                variant="contained"
              >
                {t("export.workspaceButton")}
              </Button>
            </Stack>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <Stack spacing={1.5}>
              <Typography sx={{ fontWeight: 600 }}>{t("export.exportablesTitle")}</Typography>
              <Typography sx={{ color: "text.secondary", fontSize: 13.5 }}>{t("export.exportablesHint")}</Typography>
              <Divider />
              {renderExportableRoles({
                t,
                previewState,
                exportableRoles,
                isExporting,
                onExportPerson: (role) => {
                  setPendingExport({ kind: "person", subjectName: role.displayName, roleId: role.id });
                }
              })}
            </Stack>
          </CardContent>
        </Card>
      </Stack>

      <TransferPrivacyDialog
        isExporting={isExporting}
        kind={pendingExport?.kind ?? "workspace"}
        onCancel={() => {
          setPendingExport(undefined);
        }}
        onConfirm={() => {
          void handleConfirmExport();
        }}
        open={pendingExport !== undefined}
        subjectName={pendingExport?.subjectName ?? workspaceName}
      />
    </AppShell>
  );
}

interface RenderExportableRolesInput {
  t: TFunction<"transfer">;
  previewState: ProfilePreviewViewState;
  exportableRoles: readonly ProfilePreviewTargetRole[];
  isExporting: boolean;
  onExportPerson: (role: ProfilePreviewTargetRole) => void;
}

// Renders loading, error, empty, and list states for the exportable-person list.
function renderExportableRoles(input: RenderExportableRolesInput): ReactNode {
  const { t } = input;
  if (input.previewState.status === "loading") {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
        <CircularProgress size={22} />
      </Box>
    );
  }
  if (input.previewState.status === "error") {
    return (
      <Alert severity="error">
        {t("import.upload.codeDetail", { code: input.previewState.errorCode, message: input.previewState.message })}
      </Alert>
    );
  }
  if (input.exportableRoles.length === 0) {
    return (
      <Typography data-testid="transfer-export-empty" sx={{ color: "text.secondary", fontSize: 13.5, py: 1 }}>
        {t("export.empty")}
      </Typography>
    );
  }

  return (
    <Stack divider={<Divider flexItem />} spacing={1.25} data-testid="transfer-export-person-list">
      {input.exportableRoles.map((role) => (
        <Stack direction="row" key={role.id} spacing={2} sx={{ alignItems: "center", justifyContent: "space-between" }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
            <Typography sx={{ fontWeight: 600 }}>{role.displayName}</Typography>
            {role.activeCommitNumber === undefined ? null : (
              <Chip label={t("export.commitChip", { number: role.activeCommitNumber })} size="small" variant="outlined" />
            )}
          </Stack>
          <Button
            data-testid={`transfer-export-person-${role.id}`}
            disabled={input.isExporting}
            onClick={() => {
              input.onExportPerson(role);
            }}
            size="small"
            startIcon={<FileDownloadOutlinedIcon />}
            variant="outlined"
          >
            {t("export.exportPerson")}
          </Button>
        </Stack>
      ))}
    </Stack>
  );
}
