// Tests for the shared local-timezone datetime formatter.
import { expect, test } from "vitest";
import { formatLocalDate, formatLocalDateTime } from "./datetime";

const iso = "2026-07-01T08:24:19.594Z";

test("formats an ISO timestamp with medium date and time in the given locale", () => {
  const formatted = formatLocalDateTime(iso, "en");
  const expected = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium" }).format(new Date(iso));

  // Matches a medium/medium formatter with no pinned timeZone (i.e. the runtime local zone).
  expect(formatted).toBe(expected);
  expect(formatted).toContain("2026");
  // Seconds are retained (timeStyle: medium) — the source has :19 seconds.
  expect(formatted).toMatch(/19|20/u);
});

test("varies output by application language", () => {
  const english = formatLocalDateTime(iso, "en");
  const chinese = formatLocalDateTime(iso, "zh");

  expect(chinese).not.toBe(english);
  expect(chinese).toContain("2026");
});

test("does not pin a timezone, so it agrees with a local (no-timeZone) formatter under any TZ", () => {
  // Run e.g. `TZ=Asia/Shanghai pnpm test` to exercise a non-UTC host: both formatters omit timeZone,
  // so a UTC input must render identically to the host's local rendering.
  const formatted = formatLocalDateTime(iso, "en");
  const local = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium" }).format(new Date(iso));

  expect(formatted).toBe(local);
});

test("returns the raw value unchanged for an unparseable input", () => {
  expect(formatLocalDateTime("not-a-timestamp", "en")).toBe("not-a-timestamp");
});

test("falls back to the current application language when no locale is supplied", () => {
  const formatted = formatLocalDateTime(iso);

  expect(formatted).toContain("2026");
});

test("drops seconds when timeStyle is short", () => {
  const short = formatLocalDateTime(iso, "en", "short");
  const expected = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

  // Matches a medium/short formatter with no pinned timeZone, and short never renders the second.
  expect(short).toBe(expected);
  expect(short).not.toContain(":19");
  expect(short.split(":").length).toBe(2);
});

test("formatLocalDate renders the date only, with no time component", () => {
  const dateOnly = formatLocalDate(iso, "en");
  const expected = new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(iso));

  expect(dateOnly).toBe(expected);
  expect(dateOnly).toContain("2026");
  // A date-only rendering has no clock, so it carries no "HH:MM" colon separator.
  expect(dateOnly).not.toMatch(/\d:\d/u);
});

test("formatLocalDate returns the raw value unchanged for an unparseable input", () => {
  expect(formatLocalDate("not-a-timestamp", "en")).toBe("not-a-timestamp");
});

test("formatLocalDate varies output by application language", () => {
  const english = formatLocalDate(iso, "en");
  const chinese = formatLocalDate(iso, "zh");

  expect(chinese).not.toBe(english);
  expect(chinese).toContain("2026");
});
