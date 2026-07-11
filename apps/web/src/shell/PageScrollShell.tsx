// Fixed-header page shell that fills AppShell's main region at lg and reverts to document flow at xs.

import { Box } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";

interface PageScrollShellProps {
  banner?: ReactNode;
  bodySx?: SxProps<Theme>;
  children: ReactNode;
  header: ReactNode;
  /**
   * Page canvas intent. Workspace pages use the available AppShell content area
   * (up to the wide-workbench cap); evidence and reading pages keep the
   * narrower readable canvas.
   */
  widthMode?: "workspace" | "bounded";
  /** @deprecated Prefer widthMode. Kept while older callers migrate. */
  maxWidth?: number | "none";
  screenLabel: string;
}

// Wraps page content in the shared flex column: non-shrinking header/banner slots plus a lg-clipped body that inner panes scroll inside.
// widthMode is a deterministic page-canvas contract. The legacy maxWidth="none" value maps to workspace until every caller is migrated.
export function PageScrollShell({ banner, bodySx, children, header, maxWidth, screenLabel, widthMode }: PageScrollShellProps): ReactNode {
  const resolvedWidthMode = widthMode ?? (maxWidth === "none" ? "workspace" : "bounded");
  const boundedMaxWidth = typeof maxWidth === "number" ? maxWidth : 1180;

  return (
    <Box
      data-page-width-mode={resolvedWidthMode}
      data-screen-label={screenLabel}
      sx={{
        display: "flex",
        flexDirection: "column",
        // Descendant workbenches can select their columns from this real canvas
        // width rather than treating a browser breakpoint as available space.
        containerType: "inline-size",
        height: { xs: "auto", lg: "100%" },
        maxWidth: resolvedWidthMode === "workspace" ? 1800 : boundedMaxWidth,
        minHeight: 0,
        mx: "auto",
        overflow: { xs: "visible", lg: "hidden" },
        width: "100%"
      }}
    >
      <Box sx={{ flexShrink: 0 }}>{header}</Box>
      {banner === undefined ? null : <Box sx={{ flexShrink: 0 }}>{banner}</Box>}
      <Box
        sx={[
          { flex: { lg: 1 }, minHeight: 0, mt: 2, overflow: { xs: "visible", lg: "hidden" } },
          ...(Array.isArray(bodySx) ? bodySx : [bodySx])
        ]}
      >
        {children}
      </Box>
    </Box>
  );
}
