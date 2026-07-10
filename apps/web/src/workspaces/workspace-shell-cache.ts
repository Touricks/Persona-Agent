// Module-level stale-while-revalidate cache for the workspace shell identity (name + active profile).
//
// The App Router unmounts and remounts AppShell on every intra-workspace navigation because the
// module pages under app/workspaces/[workspaceId]/ each render their own <AppShell>. Without a
// cache the sidebar would flash "Loading workspace" on every hop while the fresh fetch resolves.
// This cache is seeded during render so the very first frame after a remount already shows the
// last known identity, and the background revalidate self-corrects any staleness.
import type { WorkspaceActiveProfileSummary } from "@persona-memory/contracts";

// A workspace's shell identity is a single object: displayName and activeProfile are captured
// together and must be read back together. Splitting the fallback (loadedName ?? cachedName vs
// loadedProfile ?? cachedProfile) could resurrect a deleted activeProfile from a stale cache.
export interface WorkspaceShellIdentity {
  displayName: string;
  activeProfile?: WorkspaceActiveProfileSummary;
}

const cache = new Map<string, WorkspaceShellIdentity>();

// Reads the last known shell identity for a workspace, if any.
export function readWorkspaceShellIdentity(workspaceId: string): WorkspaceShellIdentity | undefined {
  return cache.get(workspaceId);
}

// Records the freshest shell identity for a workspace.
export function writeWorkspaceShellIdentity(workspaceId: string, identity: WorkspaceShellIdentity): void {
  cache.set(workspaceId, identity);
}

// Updates only the cached display name, preserving any cached active profile; seeds a name-only
// entry when none exists yet.
export function updateWorkspaceShellDisplayName(workspaceId: string, displayName: string): void {
  const existing = cache.get(workspaceId);
  if (existing === undefined) {
    cache.set(workspaceId, { displayName });
    return;
  }

  cache.set(workspaceId, { ...existing, displayName });
}

// Drops the cached identity for a workspace (deletion or a confirmed not-found read).
export function invalidateWorkspaceShellIdentity(workspaceId: string): void {
  cache.delete(workspaceId);
}

// Clears the entire cache; used to isolate tests.
export function clearWorkspaceShellIdentityCache(): void {
  cache.clear();
}
