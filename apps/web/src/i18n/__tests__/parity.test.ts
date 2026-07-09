// Key parity gate (PRD §7): every namespace must have an identical flattened key set in en and zh,
// so a translation can never silently fall back to English by omission.
import { describe, expect, test } from "vitest";

import { i18nNamespaces, i18nResources } from "../config";

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

// Flattens a nested resource object into sorted dot-joined leaf key paths.
function flattenKeys(value: JsonValue, prefix = ""): string[] {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return [prefix];
  }

  return Object.keys(value)
    .flatMap((key) => flattenKeys((value as { [key: string]: JsonValue })[key] as JsonValue, prefix === "" ? key : `${prefix}.${key}`))
    .sort();
}

describe("i18n key parity", () => {
  for (const namespace of i18nNamespaces) {
    test(`namespace "${namespace}" has symmetric en/zh keys`, () => {
      const enKeys = new Set(flattenKeys(i18nResources.en[namespace] as JsonValue));
      const zhKeys = new Set(flattenKeys(i18nResources.zh[namespace] as JsonValue));
      const onlyInEn = [...enKeys].filter((key) => !zhKeys.has(key)).sort();
      const onlyInZh = [...zhKeys].filter((key) => !enKeys.has(key)).sort();

      expect({ onlyInEn, onlyInZh }).toEqual({ onlyInEn: [], onlyInZh: [] });
    });
  }
});
