// Client-side root providers for Next.js App Router and MUI.

"use client";

import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import type { ReactNode } from "react";

import { shellTheme } from "../src/shell/theme";

interface AppProvidersProps {
  children: ReactNode;
}

// Owns the stable client provider order for MUI/Emotion and the app shell theme.
export function AppProviders({ children }: AppProvidersProps): ReactNode {
  return (
    <AppRouterCacheProvider>
      <ThemeProvider theme={shellTheme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </AppRouterCacheProvider>
  );
}
