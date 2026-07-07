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
      setState({ ...initialDialogState, fileName: file.name, localError: "文件超过 20MB 传输上限（file_too_large）。" });
      return;
    }
    const fileContent = await file.text();
    const previewResult = previewTransferPackage(fileContent);
    if (previewResult.status === "invalid") {
      setState({ ...initialDialogState, fileName: file.name, localError: previewResult.message });
      return;
    }
    if (previewResult.preview.kind !== "workspace") {
      setState({
        ...initialDialogState,
        fileName: file.name,
        localError: "这是单人物导出文件，请在目标工作区的 Transfer Import 页导入。"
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
          <DialogTitle>从文件导入工作区</DialogTitle>
          <DialogContent>
            <Stack spacing={1.6}>
              <Typography sx={{ color: "text.secondary", fontSize: 14 }}>
                上传工作区导出文件（.persona-transfer.json），系统将创建一个新工作区并恢复全部角色与记忆快照。
              </Typography>
              <Box>
                <Button component="label" startIcon={<FileUploadOutlinedIcon />} variant="contained">
                  选择文件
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
                  {state.fileName === undefined ? "" : `${state.fileName}：`}
                  {state.localError}
                </Alert>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={handleClose} variant="outlined">
              取消
            </Button>
          </DialogActions>
        </>
      ) : (
        <Box component="form" onSubmit={(event) => void handleSubmit(event)}>
          <DialogTitle>确认导入</DialogTitle>
          <DialogContent>
            <Stack spacing={1.6}>
              {state.preview === undefined ? null : (
                <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }} useFlexGap>
                  <Chip label={`${state.preview.roleCount} 个角色`} size="small" variant="outlined" />
                  <Chip label={`${state.preview.snapshotCount} 份记忆快照`} size="small" variant="outlined" />
                  <Chip label={state.preview.personaSchemaVersion} size="small" variant="outlined" />
                </Stack>
              )}
              <TextField
                autoFocus
                data-testid="import-workspace-name"
                fullWidth
                helperText={`${trimmedName.length}/${workspaceDisplayNameMaxLength}`}
                label="Workspace name"
                onChange={(event) => {
                  setState((current) => ({ ...current, workspaceName: event.target.value }));
                }}
                size="small"
                slotProps={{ htmlInput: { maxLength: workspaceDisplayNameMaxLength } }}
                value={state.workspaceName}
              />
              {state.apiError === undefined ? null : (
                <Alert data-testid="import-workspace-api-error" severity="error">
                  {state.apiError.errorCode}: {state.apiError.message}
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
              换文件
            </Button>
            <Button disabled={state.isImporting} onClick={handleClose} variant="outlined">
              取消
            </Button>
            <Button
              data-testid="import-workspace-submit"
              disabled={state.isImporting || trimmedName.length === 0 || trimmedName.length > workspaceDisplayNameMaxLength}
              type="submit"
              variant="contained"
            >
              {state.isImporting ? "导入中…" : "创建并恢复"}
            </Button>
          </DialogActions>
        </Box>
      )}
    </Dialog>
  );
}
