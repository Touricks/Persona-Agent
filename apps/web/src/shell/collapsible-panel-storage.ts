// Persists per-panel collapse state across sessions; SSR/no-window guarded and silently falls back on corrupt storage.
const PREFIX = "pm:collapsible-panel";

// Builds the localStorage key for one panel from its scope, workspace, and panel identifier.
export function collapsiblePanelStorageKey(scope: string, workspaceId: string, panelId: string): string {
  return `${PREFIX}:${scope}:${workspaceId}:${panelId}`;
}

// Reads the stored expanded boolean; returns undefined when no value / no window / parse fails so callers keep their default.
export function readCollapsiblePanelExpanded(key: string): boolean | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? undefined : raw === "true";
  } catch {
    return undefined;
  }
}

// Writes the expanded boolean; silently ignores missing window / quota errors.
export function writeCollapsiblePanelExpanded(key: string, expanded: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(key, expanded ? "true" : "false");
  } catch {
    /* ignore */
  }
}
