// Fixed-header page shell that fills AppShell's main region at lg and reverts to document flow at xs.

import { Box } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";

interface PageScrollShellProps {
  banner?: ReactNode;
  bodySx?: SxProps<Theme>;
  children: ReactNode;
  header: ReactNode;
  maxWidth?: number | "none";
  screenLabel: string;
}

// Wraps page content in the shared flex column: non-shrinking header/banner slots plus a lg-clipped body that inner panes scroll inside.
// maxWidth="none" opts a page into a fluid (100%) layout that fills AppShell's main region; the derived data-fluid attribute is a deterministic assertion seam.
export function PageScrollShell({ banner, bodySx, children, header, maxWidth = 1180, screenLabel }: PageScrollShellProps): ReactNode {
  return (
    <Box
      data-screen-label={screenLabel}
      {...(maxWidth === "none" ? { "data-fluid": "true" } : {})}
      sx={{
        display: "flex",
        flexDirection: "column",
        height: { xs: "auto", lg: "100%" },
        maxWidth: maxWidth === "none" ? "100%" : maxWidth,
        minHeight: 0,
        overflow: { xs: "visible", lg: "hidden" }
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
