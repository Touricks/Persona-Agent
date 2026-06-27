export * from "./v8/evidence-audit.js";
export * from "./v8/import-binding.js";
export * from "./v8/persona-answer.js";
export * from "./v8/persona-profile.js";

export function cx(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

export function statusText(value: string): string {
  return value.replaceAll("_", " ");
}

export const uiPackageStatus = "v8-phase-0";
