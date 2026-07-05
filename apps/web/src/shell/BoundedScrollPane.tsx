// Leaf list container capped at a caller-supplied maxHeight with its own vertical scrollbar.

import { Box } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";

type BoundedMaxHeight = number | string | Partial<Record<"xs" | "lg", number | string>>;

interface BoundedScrollPaneProps {
  children: ReactNode;
  dataTestId?: string;
  gateAtLg?: boolean;
  maxHeight: BoundedMaxHeight;
  sx?: SxProps<Theme>;
}

// Caps the pane at the given maxHeight and scrolls overflow; gateAtLg restricts both the cap and the scrollbar to lg and up.
export function BoundedScrollPane({ children, dataTestId, gateAtLg = false, maxHeight, sx }: BoundedScrollPaneProps): ReactNode {
  const baseSx = gateAtLg
    ? { maxHeight: { lg: maxHeight }, minHeight: 0, overflowY: { lg: "auto" }, pr: { lg: 0.5 } }
    : { maxHeight, minHeight: 0, overflowY: "auto", pr: 0.5 };

  return (
    <Box data-testid={dataTestId} sx={[baseSx, ...(Array.isArray(sx) ? sx : [sx])]}>
      {children}
    </Box>
  );
}
