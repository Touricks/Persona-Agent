// Checkbox-gated export privacy confirmation dialog, shared by workspace and person exports
// (frontend decision #5: no free-text confirmation phrase — a checkbox gates the confirm button).

"use client";

import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Typography
} from "@mui/material";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

export interface TransferPrivacyDialogProps {
  open: boolean;
  kind: "workspace" | "person";
  subjectName: string;
  isExporting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

// Renders the privacy warning + acknowledgement checkbox before any transfer export starts.
export function TransferPrivacyDialog({ open, kind, subjectName, isExporting, onCancel, onConfirm }: TransferPrivacyDialogProps): ReactNode {
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    if (open) {
      setAcknowledged(false);
    }
  }, [open]);

  return (
    <Dialog fullWidth maxWidth="sm" onClose={isExporting ? undefined : onCancel} open={open}>
      <DialogTitle>{kind === "workspace" ? "导出整个工作区" : `导出人物「${subjectName}」`}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.6}>
          <Alert severity="warning">
            导出文件为<strong>明文 JSON</strong>，包含从私人对话中提炼的真实人物画像（含对方视角记忆
            perceivedCounterpartView），敏感度不低于原始聊天记录。
          </Alert>
          <Typography sx={{ color: "text.secondary", fontSize: 14 }}>
            {kind === "workspace"
              ? "将导出本工作区的完整角色注册表与所有人物的当前记忆快照。"
              : "将导出该人物的当前记忆快照及其关系对象目录。"}
            文件与导出时的 PersonaDocument schema 版本绑定，系统升级后旧文件可能无法导入，
            <strong>不承诺跨版本长期可用</strong>。
          </Typography>
          <FormControlLabel
            control={
              <Checkbox
                checked={acknowledged}
                onChange={(event) => {
                  setAcknowledged(event.target.checked);
                }}
              />
            }
            label="我了解导出内容的敏感性，并将自行妥善保管该文件"
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={isExporting} onClick={onCancel} variant="outlined">
          取消
        </Button>
        <Button disabled={!acknowledged || isExporting} onClick={onConfirm} variant="contained">
          {isExporting ? "导出中…" : "确认导出"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
