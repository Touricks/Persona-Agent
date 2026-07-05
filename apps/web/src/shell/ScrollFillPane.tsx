// Column pane that fills its parent's height at lg and scrolls its own content instead of the page.

import { Box, Stack } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";

interface ScrollFillPaneProps {
  as?: "box" | "stack";
  children: ReactNode;
  dataTestId?: string;
  fillMode?: "flex" | "height" | "maxHeight";
  spacing?: number;
  sticky?: boolean;
  sx?: SxProps<Theme>;
}

// Applies the shared lg-only fill-and-scroll sx (flex 1 or height/maxHeight 100%, minHeight 0, overflowY auto) with an optional sticky-sidebar mode.
export function ScrollFillPane({
  as = "box",
  children,
  dataTestId,
  fillMode = "height",
  spacing,
  sticky = false,
  sx
}: ScrollFillPaneProps): ReactNode {
  const baseSx = {
    ...(fillMode === "flex" ? { flex: { lg: 1 } } : { [fillMode]: { lg: "100%" } }),
    minHeight: 0,
    overflowY: { lg: "auto" },
    pr: { lg: 0.5 },
    ...(sticky ? { alignSelf: "start", position: { lg: "sticky" }, top: 0 } : {})
  };
  const mergedSx = [baseSx, ...(Array.isArray(sx) ? sx : [sx])];

  if (as === "stack") {
    return (
      <Stack data-testid={dataTestId} spacing={spacing} sx={mergedSx}>
        {children}
      </Stack>
    );
  }

  return (
    <Box data-testid={dataTestId} sx={mergedSx}>
      {children}
    </Box>
  );
}
