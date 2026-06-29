import { existsSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

export type ProjectWorkspaceConfigurationSource = "env" | "default";

export interface ProjectWorkspaceConfiguration {
  workspaceDirectory: string;
  source: ProjectWorkspaceConfigurationSource;
  repositoryRoot: string;
  rawValue?: string;
}

export interface ReadProjectWorkspaceConfigOptions {
  repositoryRoot?: string;
  startDir?: string;
}

export class ProjectWorkspaceError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
    this.name = "ProjectWorkspaceError";
  }
}

export function readProjectWorkspaceConfig(
  env: Record<string, string | undefined> = process.env,
  options: ReadProjectWorkspaceConfigOptions = {}
): ProjectWorkspaceConfiguration {
  const repositoryRoot = resolve(options.repositoryRoot ?? findRepositoryRoot(options.startDir));
  const rawValue = env.PERSONA_PROJECT_WORKSPACE_DIR;
  if (rawValue !== undefined) {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      throw new ProjectWorkspaceError("PERSONA_PROJECT_WORKSPACE_DIR must not be empty.", "empty_path");
    }

    const workspaceDirectory = isAbsolute(trimmed) ? resolve(trimmed) : resolve(repositoryRoot, trimmed);
    return {
      workspaceDirectory,
      source: "env",
      repositoryRoot,
      rawValue: trimmed
    };
  }

  return {
    workspaceDirectory: resolve(repositoryRoot, "tmp/person-workspace"),
    source: "default",
    repositoryRoot
  };
}

export function findRepositoryRoot(startDir = process.cwd()): string {
  let currentDir = resolve(startDir);

  while (true) {
    if (existsSync(resolve(currentDir, "pnpm-workspace.yaml"))) {
      return currentDir;
    }

    const parentDir = dirname(currentDir);
    if (parentDir === currentDir) {
      return resolve(startDir);
    }
    currentDir = parentDir;
  }
}
