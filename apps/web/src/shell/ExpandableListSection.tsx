// Collapse-to-newest list section with a draggable full-list expand dialog.

"use client";

import OpenInFullIcon from "@mui/icons-material/OpenInFull";
import { Button, Chip, Stack } from "@mui/material";
import { useState, type ReactNode } from "react";
import { useTranslation } from "../i18n/config";
import { DraggableDialog } from "./DraggableDialog";

interface ExpandableListSectionProps {
  children: ReactNode;
  count: number;
  dialogTitle: string;
  disablePortalForServerRender?: boolean;
  expandLabel?: string;
  initialExpanded?: boolean;
  latest: ReactNode;
}

// Shows only the newest entry by default; the full list opens in a draggable floating window.
export function ExpandableListSection({
  children,
  count,
  dialogTitle,
  disablePortalForServerRender = false,
  expandLabel,
  initialExpanded = false,
  latest
}: ExpandableListSectionProps): ReactNode {
  const { t } = useTranslation("common");
  const [expanded, setExpanded] = useState(initialExpanded);

  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <Chip
          label={t("common:list.total", { count })}
          size="small"
          sx={{ bgcolor: "rgba(255, 255, 255, 0.06)", color: "text.secondary", fontWeight: 700 }}
        />
        {count <= 1 ? null : (
          <Button
            onClick={() => {
              setExpanded(true);
            }}
            size="small"
            startIcon={<OpenInFullIcon sx={{ fontSize: 14 }} />}
            variant="outlined"
          >
            {expandLabel ?? t("common:list.expand")}
          </Button>
        )}
      </Stack>
      {latest}
      <DraggableDialog
        disablePortalForServerRender={disablePortalForServerRender}
        onClose={() => {
          setExpanded(false);
        }}
        open={expanded}
        title={dialogTitle}
      >
        {children}
      </DraggableDialog>
    </Stack>
  );
}
