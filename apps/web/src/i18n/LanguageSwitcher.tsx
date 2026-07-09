// Shared EN <-> ZH language toggle. Writes the pm_lang cookie, flips the live i18next language,
// and updates <html lang> so the next navigation/refresh renders the same language on the server.
// This is a toggle (no free-text input), so it does not touch the repo free-text testing policy.

"use client";

import LanguageOutlinedIcon from "@mui/icons-material/LanguageOutlined";
import Button from "@mui/material/Button";
import type { ReactNode } from "react";

import { useTranslation } from "./config";
import { languageCookieMaxAgeSeconds, languageCookieName, normalizeLanguage } from "./language";

interface LanguageSwitcherProps {
  compact?: boolean;
}

// Renders the language toggle; label shows the language you would switch to.
export function LanguageSwitcher({ compact = false }: LanguageSwitcherProps): ReactNode {
  const { t, i18n } = useTranslation("common");
  const current = normalizeLanguage(i18n.language);
  const next = current === "en" ? "zh" : "en";
  const label = current === "en" ? t("language.toChinese") : t("language.toEnglish");

  // Persists the choice and flips the live language without any page reload.
  function handleToggle(): void {
    document.cookie = `${languageCookieName}=${next}; path=/; max-age=${languageCookieMaxAgeSeconds}; samesite=lax`;
    document.documentElement.lang = next;
    void i18n.changeLanguage(next);
  }

  return (
    <Button
      aria-label={t("language.switchAriaLabel")}
      data-testid="language-switcher"
      onClick={handleToggle}
      size="small"
      startIcon={<LanguageOutlinedIcon sx={{ fontSize: 16 }} />}
      sx={{
        color: "#AAB2C3",
        borderRadius: 1.4,
        fontSize: compact ? "0.72rem" : "0.78rem",
        fontWeight: 700,
        minWidth: "auto",
        px: compact ? 1 : 1.2,
        py: 0.4,
        textTransform: "none",
        border: "1px solid rgba(255, 255, 255, 0.12)",
        "&:hover": { background: "rgba(255, 255, 255, 0.05)", borderColor: "rgba(255, 255, 255, 0.2)" }
      }}
      variant="text"
    >
      {label}
    </Button>
  );
}
