import { constants } from "node:fs";
import { access, mkdir, stat } from "node:fs/promises";
import { resolve } from "node:path";

import type { ProjectWorkspaceConfiguration } from "./config.js";
import { ProjectWorkspaceError } from "./config.js";
import { ensureProjectWorkspaceManifest, type ProjectWorkspaceManifestOptions } from "./manifest.js";

export interface PreparedProjectWorkspace {
  rootDir: string;
  personDir: string;
  documentsDir: string;
  manifestPath: string;
}

export type PrepareProjectWorkspaceOptions = ProjectWorkspaceManifestOptions;

export async function prepareProjectWorkspace(
  config: ProjectWorkspaceConfiguration,
  options: PrepareProjectWorkspaceOptions = {}
): Promise<PreparedProjectWorkspace> {
  const rootDir = config.workspaceDirectory;
  await ensureDirectory(rootDir, "Project workspace path is not a directory");
  await access(rootDir, constants.W_OK);

  const personDir = resolve(rootDir, ".person");
  await ensureDirectory(personDir, "Project workspace .person path is not a directory");
  const documentsDir = resolve(personDir, "documents");
  await ensureDirectory(documentsDir, "Project workspace documents path is not a directory");

  const workspace: PreparedProjectWorkspace = {
    rootDir,
    personDir,
    documentsDir,
    manifestPath: resolve(personDir, "manifest.json")
  };
  await ensureProjectWorkspaceManifest(workspace, config, options);
  return workspace;
}

async function ensureDirectory(path: string, message: string): Promise<void> {
  try {
    const info = await stat(path);
    if (!info.isDirectory()) {
      throw new ProjectWorkspaceError(`${message}: ${path}`, "path_not_directory");
    }
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      await mkdir(path, { recursive: true });
      return;
    }
    throw error;
  }
}
