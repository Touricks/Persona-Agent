export function cx(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

export function statusText(value: string): string {
  return value.replaceAll("_", " ");
}

export const uiPackageStatus = "v8-phase-0";
