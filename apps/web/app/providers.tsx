"use client";

import { CssBaseline, ThemeProvider } from "@mui/material";
import { type ReactNode } from "react";

import { personaTheme } from "../src/theme";
import { WorkspaceProvider } from "./workspace-context";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={personaTheme}>
      <CssBaseline />
      <WorkspaceProvider>{children}</WorkspaceProvider>
    </ThemeProvider>
  );
}
