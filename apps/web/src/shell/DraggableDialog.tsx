// Draggable floating dialog for expanded list views, constrained to the browser viewport.

"use client";

import CloseIcon from "@mui/icons-material/Close";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import { Box, Dialog, DialogContent, IconButton, Typography } from "@mui/material";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

interface DraggableDialogProps {
  children: ReactNode;
  disablePortalForServerRender?: boolean;
  onClose(): void;
  open: boolean;
  title: string;
}

// Renders an MUI dialog whose title bar drags the window with hand-rolled pointer events.
// react-draggable is intentionally avoided: it relies on findDOMNode, which React 19 removed.
export function DraggableDialog({ children, disablePortalForServerRender = false, onClose, open, title }: DraggableDialogProps): ReactNode {
  const paperRef = useRef<HTMLDivElement | null>(null);
  const offsetRef = useRef({ x: 0, y: 0 });
  const dragStartRef = useRef<{ pointerX: number; pointerY: number; baseX: number; baseY: number } | undefined>(undefined);
  const [isDragging, setIsDragging] = useState(false);

  // Resets the drag offset whenever the dialog reopens.
  useEffect(() => {
    if (open) {
      offsetRef.current = { x: 0, y: 0 };
      applyPaperTransform(paperRef.current, offsetRef.current);
    }
  }, [open]);

  // Window pointer listeners exist only while a drag is active, keeping SSR and hydration untouched.
  useEffect(() => {
    if (!isDragging) {
      return;
    }

    function handlePointerMove(event: PointerEvent): void {
      const start = dragStartRef.current;
      const paper = paperRef.current;
      if (start === undefined || paper === null) {
        return;
      }

      const rect = paper.getBoundingClientRect();
      const baseLeft = rect.left - offsetRef.current.x;
      const baseTop = rect.top - offsetRef.current.y;
      const minX = -baseLeft;
      const maxX = window.innerWidth - rect.width - baseLeft;
      const minY = -baseTop;
      const maxY = window.innerHeight - rect.height - baseTop;
      const nextX = clamp(start.baseX + event.clientX - start.pointerX, minX, Math.max(minX, maxX));
      const nextY = clamp(start.baseY + event.clientY - start.pointerY, minY, Math.max(minY, maxY));
      offsetRef.current = { x: nextX, y: nextY };
      applyPaperTransform(paper, offsetRef.current);
    }

    function handlePointerUp(): void {
      dragStartRef.current = undefined;
      setIsDragging(false);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [isDragging]);

  // Starts a title-bar drag from the current offset.
  function handleTitlePointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    dragStartRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      baseX: offsetRef.current.x,
      baseY: offsetRef.current.y
    };
    setIsDragging(true);
  }

  return (
    <Dialog
      aria-labelledby="draggable-dialog-title"
      disablePortal={disablePortalForServerRender}
      maxWidth={false}
      onClose={onClose}
      open={open}
      slotProps={{
        backdrop: {
          sx: {
            backdropFilter: "blur(5px)",
            backgroundColor: "rgba(2, 6, 23, 0.72)"
          }
        },
        paper: {
          ref: paperRef,
          sx: {
            background: "rgba(12, 16, 32, 0.96)",
            border: "1px solid rgba(34, 211, 238, 0.25)",
            borderRadius: 3,
            boxShadow: "0 30px 90px rgba(0, 0, 0, 0.62)",
            maxHeight: "85vh",
            maxWidth: "90vw",
            width: "min(90vw, 760px)"
          }
        }
      }}
    >
      <Box
        id="draggable-dialog-title"
        onPointerDown={handleTitlePointerDown}
        sx={{
          alignItems: "center",
          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
          cursor: isDragging ? "grabbing" : "grab",
          display: "flex",
          gap: 1,
          px: 2,
          py: 1.4,
          touchAction: "none",
          userSelect: "none"
        }}
      >
        <DragIndicatorIcon sx={{ color: "text.secondary", fontSize: 18 }} />
        <Typography sx={{ flex: 1, fontWeight: 800 }}>{title}</Typography>
        <IconButton
          aria-label="Close expanded view"
          onClick={onClose}
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
          size="small"
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>
      <DialogContent sx={{ overflow: "auto", p: 2 }}>{children}</DialogContent>
    </Dialog>
  );
}

// Applies the drag offset directly to the paper element to avoid per-frame re-renders.
function applyPaperTransform(paper: HTMLDivElement | null, offset: { x: number; y: number }): void {
  if (paper !== null) {
    paper.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
  }
}

// Clamps a value into an inclusive range.
function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
