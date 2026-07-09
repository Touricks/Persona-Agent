// Single synchronous i18next instance for the PersonaHub web app (EN default, ZH optional).
//
// Design invariants (PRD §3/§4):
// - One instance, resources inlined at build time (no async backend / network lazy-load).
// - `initAsync: false` so init and `changeLanguage` resolve synchronously once resources
//   are present, which lets the server render the correct first frame in one pass (no en flash).
// - `react.useSuspense: false` so components render synchronously without a Suspense boundary.
// - Importing this module (e.g. via the re-exported `useTranslation`) initializes the singleton,
//   so components rendered without an <I18nextProvider> (server-static test renders) still resolve
//   English defaults instead of raw keys.

import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";

import { fallbackLanguage, supportedLanguages } from "./language";

import enChat from "./locales/en/chat.json";
import enCommon from "./locales/en/common.json";
import enImport from "./locales/en/import.json";
import enLanding from "./locales/en/landing.json";
import enProfile from "./locales/en/profile.json";
import enRoles from "./locales/en/roles.json";
import enTrace from "./locales/en/trace.json";
import enTransfer from "./locales/en/transfer.json";
import enWorkbench from "./locales/en/workbench.json";
import enWorkspace from "./locales/en/workspace.json";

import zhChat from "./locales/zh/chat.json";
import zhCommon from "./locales/zh/common.json";
import zhImport from "./locales/zh/import.json";
import zhLanding from "./locales/zh/landing.json";
import zhProfile from "./locales/zh/profile.json";
import zhRoles from "./locales/zh/roles.json";
import zhTrace from "./locales/zh/trace.json";
import zhTransfer from "./locales/zh/transfer.json";
import zhWorkbench from "./locales/zh/workbench.json";
import zhWorkspace from "./locales/zh/workspace.json";

// Per-module namespaces; shared high-frequency nouns live only in `common` and are referenced elsewhere.
export const i18nNamespaces = [
  "common",
  "landing",
  "workbench",
  "workspace",
  "trace",
  "import",
  "transfer",
  "chat",
  "roles",
  "profile"
] as const;

export const i18nResources = {
  en: {
    common: enCommon,
    landing: enLanding,
    workbench: enWorkbench,
    workspace: enWorkspace,
    trace: enTrace,
    import: enImport,
    transfer: enTransfer,
    chat: enChat,
    roles: enRoles,
    profile: enProfile
  },
  zh: {
    common: zhCommon,
    landing: zhLanding,
    workbench: zhWorkbench,
    workspace: zhWorkspace,
    trace: zhTrace,
    import: zhImport,
    transfer: zhTransfer,
    chat: zhChat,
    roles: zhRoles,
    profile: zhProfile
  }
} as const;

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: i18nResources,
    lng: fallbackLanguage,
    fallbackLng: fallbackLanguage,
    supportedLngs: [...supportedLanguages],
    ns: [...i18nNamespaces],
    defaultNS: "common",
    initAsync: false,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
    returnNull: false
  });
}

export { useTranslation };
export default i18n;
