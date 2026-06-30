// Root Next.js layout for the PersonaMemory web app.

import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: "PersonaMemory",
  description: "PersonaMemory workspace shell"
};

interface RootLayoutProps {
  children: ReactNode;
}

// Provides the document shell for all App Router pages.
export default function RootLayout({ children }: RootLayoutProps): ReactNode {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
