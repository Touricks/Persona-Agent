// Pure language constants shared by the server layout and the client i18next instance.
// Kept free of i18next imports so Server Components can read it without pulling the runtime.

export const supportedLanguages = ["en", "zh"] as const;
export type AppLanguage = (typeof supportedLanguages)[number];

export const fallbackLanguage: AppLanguage = "en";

// Cookie the server layout reads to pick the SSR first-frame language (see PRD §4 hydration contract).
export const languageCookieName = "pm_lang";

// One year, so a chosen language survives refresh, navigation, and re-login.
export const languageCookieMaxAgeSeconds = 60 * 60 * 24 * 365;

// Coerces any cookie/header/runtime value to a supported language, defaulting to English.
export function normalizeLanguage(value: string | null | undefined): AppLanguage {
  return value === "zh" ? "zh" : "en";
}
