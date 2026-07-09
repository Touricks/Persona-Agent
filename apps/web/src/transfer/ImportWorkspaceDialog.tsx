// Workbench two-step workspace import dialog (frontend decision #4): ① upload + client zod
// pre-validation + package summary → ② workspace name form (prefilled from the package, editable)
// → create-and-restore, then the caller routes into the new workspace.

"use client";

import FileUploadOutlinedIcon from "@mui/icons-material/FileUploadOutlined";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography
} from "@mui/material";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { useState } from "react";
import { workspaceDisplayNameMaxLength } from "@persona-memory/contracts";

import { useTranslation } from "../i18n/config";
import {
  importWorkspaceFromFile,
  previewTransferPackage,
  transferImportMaxFileBytes,
  type TransferApiErrorState,
  type TransferPackagePreview
} from "./transfer-client";

export interface ImportWorkspaceDialogProps {
  open: boolean;
  onCancel: () => void;
  onImported: (workspaceId: string) => void;
}

interface DialogState {
  step: 0 | 1;
  fileName: string | undefined;
  fileContent: string | undefined;
  preview: TransferPackagePreview | undefined;
  localError: string | undefined;
  apiError: TransferApiErrorState | undefined;
  workspaceName: string;
  isImporting: boolean;
}

const initialDialogState: DialogState = {
  step: 0,
  fileName: undefined,
  fileContent: undefined,
  preview: undefined,
  localError: undefined,
  apiError: undefined,
  workspaceName: "",
  isImporting: false
};

// Renders the Workbench "import workspace from file" dialog.
export function ImportWorkspaceDialog({ open, onCancel, onImported }: ImportWorkspaceDialogProps): ReactNode {
  const { t } = useTranslation("transfer");
  const [state, setState] = useState<DialogState>(initialDialogState);

  // Closes and resets unless an import is in flight.
  function handleClose(): void {
    if (!state.isImporting) {
      setState(initialDialogState);
      onCancel();
    }
  }

  // Reads the chosen file, pre-checks size, and runs the client-side zod package preview.
  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) {
      return;
    }
    if (file.size > transferImportMaxFileBytes) {
      setState({ ...initialDialogState, fileName: file.name, localError: t("workspaceDialog.oversize") });
      return;
    }
    const fileContent = await file.text();
    const previewResult = previewTransferPackage(fileContent);
    if (previewResult.status === "invalid") {
      setState({
        ...initialDialogState,
        fileName: file.name,
        localError: t(previewResult.reason === "invalid_json" ? "preview.invalidJson" : "preview.invalidPackage")
      });
      return;
    }
    if (previewResult.preview.kind !== "workspace") {
      setState({
        ...initialDialogState,
        fileName: file.name,
        localError: t("workspaceDialog.notWorkspaceFile")
      });
      return;
    }

    setState({
      ...initialDialogState,
      step: 1,
      fileName: file.name,
      fileContent,
      preview: previewResult.preview,
      workspaceName: (previewResult.preview.workspaceName ?? "").slice(0, workspaceDisplayNameMaxLength)
    });
  }

  // Creates the workspace and restores the package via the transfer import API.
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (state.fileContent === undefined) {
      return;
    }
    setState((current) => ({ ...current, isImporting: true, apiError: undefined }));
    const result = await importWorkspaceFromFile({ fileContent: state.fileContent, workspaceName: state.workspaceName.trim() });
    if (result.status === "error") {
      setState((current) => ({ ...current, isImporting: false, apiError: result }));
      return;
    }

    const workspaceId = result.response.workspaceId;
    setState(initialDialogState);
    onImported(workspaceId);
  }

  const trimmedName = state.workspaceName.trim();

  return (
    <Dialog fullWidth maxWidth="sm" onClose={handleClose} open={open}>
      {state.step === 0 ? (
        <>
          <DialogTitle>{t("workspaceDialog.step0Title")}</DialogTitle>
          <DialogContent>
            <Stack spacing={1.6}>
              <Typography sx={{ color: "text.secondary", fontSize: 14 }}>{t("workspaceDialog.step0Hint")}</Typography>
              <Box>
                <Button component="label" startIcon={<FileUploadOutlinedIcon />} variant="contained">
                  {t("workspaceDialog.chooseFile")}
                  <input
                    accept="application/json,.json"
                    data-testid="import-workspace-file-input"
                    hidden
                    onChange={(event) => {
                      void handleFileSelected(event);
                    }}
                    type="file"
                  />
                </Button>
              </Box>
              {state.localError === undefined ? null : (
                <Alert data-testid="import-workspace-file-error" severity="error">
                  {state.fileName === undefined
                    ? state.localError
                    : t("import.upload.fileErrorHeadline", { fileName: state.fileName, detail: state.localError ?? "" })}
                </Alert>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={handleClose} variant="outlined">
              {t("workspaceDialog.cancel")}
            </Button>
          </DialogActions>
        </>
      ) : (
        <Box component="form" onSubmit={(event) => void handleSubmit(event)}>
          <DialogTitle>{t("workspaceDialog.confirmTitle")}</DialogTitle>
          <DialogContent>
            <Stack spacing={1.6}>
              {state.preview === undefined ? null : (
                <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }} useFlexGap>
                  <Chip label={t("workspaceDialog.roleCount", { count: state.preview.roleCount })} size="small" variant="outlined" />
                  <Chip label={t("workspaceDialog.snapshotCount", { count: state.preview.snapshotCount })} size="small" variant="outlined" />
                  <Chip label={state.preview.personaSchemaVersion} size="small" variant="outlined" />
                </Stack>
              )}
              <TextField
                autoFocus
                data-testid="import-workspace-name"
                fullWidth
                helperText={`${trimmedName.length}/${workspaceDisplayNameMaxLength}`}
                label={t("workspaceDialog.nameLabel")}
                onChange={(event) => {
                  setState((current) => ({ ...current, workspaceName: event.target.value }));
                }}
                size="small"
                slotProps={{ htmlInput: { maxLength: workspaceDisplayNameMaxLength } }}
                value={state.workspaceName}
              />
              {state.apiError === undefined ? null : (
                <Alert data-testid="import-workspace-api-error" severity="error">
                  {t("import.upload.codeDetail", { code: state.apiError.errorCode, message: state.apiError.message })}
                </Alert>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button
              disabled={state.isImporting}
              onClick={() => {
                setState((current) => ({ ...initialDialogState, workspaceName: "", fileName: current.fileName }));
              }}
              variant="outlined"
            >
              {t("workspaceDialog.changeFile")}
            </Button>
            <Button disabled={state.isImporting} onClick={handleClose} variant="outlined">
              {t("workspaceDialog.cancel")}
            </Button>
            <Button
              data-testid="import-workspace-submit"
              disabled={state.isImporting || trimmedName.length === 0 || trimmedName.length > workspaceDisplayNameMaxLength}
              type="submit"
              variant="contained"
            >
              {state.isImporting ? t("workspaceDialog.importing") : t("workspaceDialog.createAndRestore")}
            </Button>
          </DialogActions>
        </Box>
      )}
    </Dialog>
  );
}
