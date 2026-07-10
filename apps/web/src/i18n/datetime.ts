// Shared local-timezone datetime formatting for build and trace timestamps (D1).
//
// Server timestamps are Postgres `now()` ISO-8601 UTC strings; the DTO layer stays UTC. Only the
// display layer localizes them, here, into the browser's local timezone and the current application
// language. `Intl.DateTimeFormat` is called without a `timeZone`, so it resolves the runtime's local
// zone (the browser's for client renders). `timeStyle: "medium"` keeps seconds because build steps
// often complete inside a minute and the second is meaningful.

import i18n from "./config";
import { normalizeLanguage } from "./language";

// Formats an ISO-8601 timestamp for display in the local timezone and the current app language.
// `locale` defaults to the shared i18next instance's active language; tests inject it explicitly so
// they never depend on global instance state. Unparseable input is returned unchanged so the UI shows
// the raw value rather than "Invalid Date".
export function formatLocalDateTime(value: string, locale?: string): string {
  if (Number.isNaN(Date.parse(value))) {
    return value;
  }

  const resolvedLocale = locale ?? normalizeLanguage(i18n.language);
  return new Intl.DateTimeFormat(resolvedLocale, {
    dateStyle: "medium",
    timeStyle: "medium"
  }).format(new Date(value));
}
