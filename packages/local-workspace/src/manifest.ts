import { existsSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";

import type { ProjectWorkspaceConfiguration } from "./config.js";
import { ProjectWorkspaceError } from "./config.js";
import type { PreparedProjectWorkspace } from "./paths.js";

export const PROJECT_WORKSPACE_MANIFEST_KIND = "persona-agent.project-workspace";
export const PROJECT_WORKSPACE_MANIFEST_VERSION = 1;

export interface ProjectWorkspaceManifest {
  manifestKind: typeof PROJECT_WORKSPACE_MANIFEST_KIND;
  manifestVersion: typeof PROJECT_WORKSPACE_MANIFEST_VERSION;
  workspaceDirectory: string;
  personDirectory: string;
  configurationSource: ProjectWorkspaceConfiguration["source"];
  createdAt: string;
  updatedAt: string;
  documentCount: number;
}

export interface ProjectWorkspaceManifestOptions {
  now?: () => string;
  documentCount?: number;
}

export async function ensureProjectWorkspaceManifest(
  workspace: PreparedProjectWorkspace,
  config: ProjectWorkspaceConfiguration,
  options: ProjectWorkspaceManifestOptions = {}
): Promise<ProjectWorkspaceManifest> {
  const now = options.now?.() ?? new Date().toISOString();
  const existing = readProjectWorkspaceManifestIfExists(workspace.manifestPath);
  if (existing) {
    assertProjectWorkspaceManifestCompatible(existing, workspace);
  }

  const manifest: ProjectWorkspaceManifest = {
    manifestKind: PROJECT_WORKSPACE_MANIFEST_KIND,
    manifestVersion: PROJECT_WORKSPACE_MANIFEST_VERSION,
    workspaceDirectory: workspace.rootDir,
    personDirectory: workspace.personDir,
    configurationSource: config.source,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    documentCount: options.documentCount ?? existing?.documentCount ?? 0
  };
  await writeFile(workspace.manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return manifest;
}

export function readProjectWorkspaceManifest(path: string): ProjectWorkspaceManifest {
  const manifest = readProjectWorkspaceManifestIfExists(path);
  if (!manifest) {
    throw new ProjectWorkspaceError(`Project workspace manifest is missing: ${path}`, "manifest_missing");
  }
  return manifest;
}

export function readProjectWorkspaceManifestIfExists(path: string): ProjectWorkspaceManifest | null {
  if (!existsSync(path)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new ProjectWorkspaceError(
      `Project workspace manifest is malformed: ${path}`,
      error instanceof SyntaxError ? "manifest_malformed" : "manifest_unreadable"
    );
  }

  if (!isProjectWorkspaceManifest(parsed)) {
    throw new ProjectWorkspaceError(`Project workspace manifest is malformed: ${path}`, "manifest_malformed");
  }
  return parsed;
}

export function assertProjectWorkspaceManifestCompatible(
  manifest: ProjectWorkspaceManifest,
  workspace: Pick<PreparedProjectWorkspace, "rootDir" | "personDir">
): void {
  if (
    manifest.manifestKind !== PROJECT_WORKSPACE_MANIFEST_KIND ||
    manifest.manifestVersion !== PROJECT_WORKSPACE_MANIFEST_VERSION ||
    manifest.workspaceDirectory !== workspace.rootDir ||
    manifest.personDirectory !== workspace.personDir
  ) {
    throw new ProjectWorkspaceError("Project workspace manifest is incompatible with the effective .person directory.", "manifest_incompatible");
  }
}

function isProjectWorkspaceManifest(value: unknown): value is ProjectWorkspaceManifest {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    candidate.manifestKind === PROJECT_WORKSPACE_MANIFEST_KIND &&
    candidate.manifestVersion === PROJECT_WORKSPACE_MANIFEST_VERSION &&
    typeof candidate.workspaceDirectory === "string" &&
    typeof candidate.personDirectory === "string" &&
    (candidate.configurationSource === "env" || candidate.configurationSource === "default") &&
    typeof candidate.createdAt === "string" &&
    typeof candidate.updatedAt === "string" &&
    typeof candidate.documentCount === "number"
  );
}
