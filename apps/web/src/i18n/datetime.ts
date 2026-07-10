// Shared local-timezone datetime formatting for build and trace timestamps (D1).
//
// Server timestamps are Postgres `now()` ISO-8601 UTC strings; the DTO layer stays UTC. Only the
// display layer localizes them, here, into the browser's local timezone and the current application
// language. `Intl.DateTimeFormat` is called without a `timeZone`, so it resolves the runtime's local
// zone (the browser's for client renders).
//
// Contract by call site:
// - `formatLocalDateTime(value)` defaults to `timeStyle: "medium"` (with seconds), which build-run
//   fields and trace detail views need because those steps often complete inside a minute and the
//   second is meaningful.
// - `formatLocalDateTime(value, locale, "short")` drops seconds for dense trace lists where minute
//   precision is enough and the extra digits are noise.
// - `formatLocalDate(value)` renders date only (no time) for catalog/activity rows that show a day.

import i18n from "./config";
import { normalizeLanguage } from "./language";

// Formats an ISO-8601 timestamp for display in the local timezone and the current app language.
// `locale` defaults to the shared i18next instance's active language; tests inject it explicitly so
// they never depend on global instance state. `timeStyle` defaults to "medium" (seconds shown); pass
// "short" for dense lists. Unparseable input is returned unchanged so the UI shows the raw value
// rather than "Invalid Date".
export function formatLocalDateTime(value: string, locale?: string, timeStyle: "short" | "medium" = "medium"): string {
  if (Number.isNaN(Date.parse(value))) {
    return value;
  }

  const resolvedLocale = locale ?? normalizeLanguage(i18n.language);
  return new Intl.DateTimeFormat(resolvedLocale, {
    dateStyle: "medium",
    timeStyle
  }).format(new Date(value));
}

// Formats an ISO-8601 timestamp as a date only (no time) in the local timezone and current app
// language. Same locale defaulting and unparseable-input passthrough as `formatLocalDateTime`.
export function formatLocalDate(value: string, locale?: string): string {
  if (Number.isNaN(Date.parse(value))) {
    return value;
  }

  const resolvedLocale = locale ?? normalizeLanguage(i18n.language);
  return new Intl.DateTimeFormat(resolvedLocale, {
    dateStyle: "medium"
  }).format(new Date(value));
}
