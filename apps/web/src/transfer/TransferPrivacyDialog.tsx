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
import { Trans } from "react-i18next";

import { useTranslation } from "../i18n/config";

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
  const { t } = useTranslation("transfer");
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    if (open) {
      setAcknowledged(false);
    }
  }, [open]);

  return (
    <Dialog fullWidth maxWidth="sm" onClose={isExporting ? undefined : onCancel} open={open}>
      <DialogTitle>{kind === "workspace" ? t("privacy.titleWorkspace") : t("privacy.titlePerson", { name: subjectName })}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.6}>
          <Alert severity="warning">
            <Trans components={{ strong: <strong /> }} i18nKey="privacy.warning" t={t} />
          </Alert>
          <Typography sx={{ color: "text.secondary", fontSize: 14 }}>
            {kind === "workspace" ? t("privacy.bodyWorkspace") : t("privacy.bodyPerson")}
            <Trans components={{ strong: <strong /> }} i18nKey="privacy.bodyTail" t={t} />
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
            label={t("privacy.acknowledge")}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={isExporting} onClick={onCancel} variant="outlined">
          {t("privacy.cancel")}
        </Button>
        <Button disabled={!acknowledged || isExporting} onClick={onConfirm} variant="contained">
          {isExporting ? t("privacy.exporting") : t("privacy.confirm")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
