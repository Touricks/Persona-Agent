// Root Next.js layout for the PersonaMemory web app.
//
// Reads the pm_lang cookie on the server so <html lang> and the initial i18next language match the
// user's choice on the very first frame (PRD §4 hydration contract). Calling cookies() opts the root
// layout into dynamic rendering, which is acceptable for this login-gated, per-workspace app.

import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { languageCookieName, normalizeLanguage } from "../src/i18n/language";

import "./globals.css";
import { AppProviders } from "./providers";

export const metadata: Metadata = {
  title: "PersonaHub",
  description: "PersonaHub workspace shell"
};

interface RootLayoutProps {
  children: ReactNode;
}

// Provides the document shell for all App Router pages.
export default async function RootLayout({ children }: RootLayoutProps): Promise<ReactNode> {
  const cookieStore = await cookies();
  const initialLanguage = normalizeLanguage(cookieStore.get(languageCookieName)?.value);

  return (
    <html lang={initialLanguage} suppressHydrationWarning>
      <body>
        <AppProviders initialLanguage={initialLanguage}>{children}</AppProviders>
      </body>
    </html>
  );
}
