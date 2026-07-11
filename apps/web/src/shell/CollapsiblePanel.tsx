// Shared controlled disclosure panel: a glass shell whose heading row toggles a MUI Collapse body.
// Controlled (expanded/onToggle live in the parent so a grid can recompute column widths from collapse state);
// namespace-agnostic — every visible/accessible string arrives via props so the component carries no literals.

"use client";

import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Box, Collapse, Typography } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";

// Glass shell tokens copied from chat's glassPanelSx (PersonaChatPage.tsx) so this shared shell owns the single
// border/blur/shadow layer; callers strip their own glass box to avoid a doubled frame.
const glassShellSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(255, 255, 255, 0.10)",
  borderRadius: 3,
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.34)",
  p: { xs: 2.25, md: 2.75 }
} as const;

// Neutral eyebrow default; callers pass their own accent eyebrow via titleSx.
const neutralEyebrowSx = {
  fontSize: "0.72rem",
  fontWeight: 900,
  letterSpacing: "0.06em",
  textTransform: "uppercase"
} as const;

interface CollapsiblePanelProps {
  actions?: ReactNode;
  bodySx?: SxProps<Theme>;
  children: ReactNode;
  contentId: string;
  expanded: boolean;
  fillHeight?: boolean;
  onToggle: () => void;
  shellSx?: SxProps<Theme>;
  summary?: ReactNode;
  title: string;
  titleSx?: SxProps<Theme>;
  titleTestId: string;
}

// Renders a controlled collapsible glass panel with a heading-wrapped disclosure button and a Collapse body.
export function CollapsiblePanel({
  actions,
  bodySx,
  children,
  contentId,
  expanded,
  fillHeight = false,
  onToggle,
  shellSx,
  summary,
  title,
  titleSx,
  titleTestId
}: CollapsiblePanelProps): ReactNode {
  const headerSx: SxProps<Theme> = {
    alignItems: "center",
    background: "transparent",
    border: 0,
    color: "inherit",
    cursor: "pointer",
    display: "flex",
    flexDirection: "row",
    flexShrink: 0,
    gap: 0.75,
    justifyContent: "space-between",
    p: 0,
    textAlign: "left",
    width: "100%",
    ...(fillHeight
      ? {
          "@container (min-width: 1102px)": {
            flexDirection: expanded ? "row" : "column",
            justifyContent: expanded ? "space-between" : "flex-start"
          }
        }
      : {})
  };

  const collapseSx: SxProps<Theme> | undefined = fillHeight
    ? {
        minHeight: 0,
        ...(expanded ? { "@container (min-width: 1102px)": { flex: 1 } } : {}),
        "@container (min-width: 1102px)": {
          "& .MuiCollapse-wrapper": { height: "100%" },
          "& .MuiCollapse-wrapperInner": { height: "100%" }
        }
      }
    : undefined;

  return (
    <Box
      sx={[
        fillHeight
          ? {
              ...glassShellSx,
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
              "@container (min-width: 1102px)": { height: "100%", overflow: "hidden" }
            }
          : { ...glassShellSx },
        ...(Array.isArray(shellSx) ? shellSx : [shellSx])
      ]}
    >
      <Box sx={{ alignItems: "center", display: "flex", flexShrink: 0, gap: 1, minHeight: 44 }}>
        <Typography component="h2" sx={{ flex: 1, m: 0, minWidth: 0 }}>
          <Box aria-controls={contentId} aria-expanded={expanded} component="button" onClick={onToggle} sx={headerSx} type="button">
            <Box
              component="span"
              data-testid={titleTestId}
              sx={[
                ...(Array.isArray(titleSx) ? titleSx : [titleSx ?? neutralEyebrowSx]),
                {
                  writingMode: "horizontal-tb",
                  ...(fillHeight && !expanded ? { "@container (min-width: 1102px)": { writingMode: "vertical-rl" } } : {})
                }
              ]}
            >
              {title}
            </Box>
            {summary === undefined ? null : <Box component="span" sx={{ display: "inline-flex", flexWrap: "wrap", gap: 0.5, minWidth: 0 }}>{summary}</Box>}
            {expanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
          </Box>
        </Typography>
        {actions === undefined ? null : <Box sx={{ alignItems: "center", display: "flex", flexShrink: 0, gap: 0.75 }}>{actions}</Box>}
      </Box>
      <Collapse in={expanded} sx={collapseSx} timeout="auto">
        <Box
          id={contentId}
          sx={[
            ...(fillHeight ? [{ minHeight: 0, "@container (min-width: 1102px)": { height: "100%" } }] : []),
            ...(Array.isArray(bodySx) ? bodySx : [bodySx])
          ]}
        >
          {children}
        </Box>
      </Collapse>
    </Box>
  );
}
