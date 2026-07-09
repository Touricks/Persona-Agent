// Client-side root providers for Next.js App Router and MUI.

"use client";

import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";

import i18n from "../src/i18n/config";
import { normalizeLanguage } from "../src/i18n/language";
import { shellTheme } from "../src/shell/theme";

interface AppProvidersProps {
  children: ReactNode;
  initialLanguage?: string;
}

// Owns the stable client provider order for i18n, MUI/Emotion, and the app shell theme.
export function AppProviders({ children, initialLanguage }: AppProvidersProps): ReactNode {
  // Align the singleton to the server-resolved language before the first render. Resources are
  // inlined and `initImmediate: false`, so this takes effect synchronously (no en flash for zh).
  const language = normalizeLanguage(initialLanguage);
  if (i18n.language !== language) {
    void i18n.changeLanguage(language);
  }

  return (
    <I18nextProvider i18n={i18n}>
      <AppRouterCacheProvider>
        <ThemeProvider theme={shellTheme}>
          <CssBaseline />
          {children}
        </ThemeProvider>
      </AppRouterCacheProvider>
    </I18nextProvider>
  );
}
