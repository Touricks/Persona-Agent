// Drift guard: the Import UI field-reference table renders en `canonical.fields.*` copy, while the
// copyable conversion prompt embeds CANONICAL_FIELD_REFERENCE[].rule verbatim. If the two diverge the
// UI table and the prompt contract silently disagree, so this test pins them to the same text.
import { expect, test } from "vitest";

import enImport from "../i18n/locales/en/import.json";
import { CANONICAL_FIELD_REFERENCE } from "./canonical-conversion-prompt";

test("en canonical field reference copy matches the prompt field contract verbatim", () => {
  const fields = enImport.canonical.fields as Record<string, string>;

  for (const row of CANONICAL_FIELD_REFERENCE) {
    expect(fields[row.field]).toBe(row.rule);
  }
});
