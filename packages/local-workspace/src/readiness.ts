import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";

import type { ProjectWorkspaceConfiguration } from "./config.js";
import { ProjectWorkspaceError } from "./config.js";
import {
  assertProjectWorkspaceManifestCompatible,
  readProjectWorkspaceManifestIfExists
} from "./manifest.js";

export type ProjectWorkspaceReadinessStatus = "ready" | "not_prepared" | "invalid";
export type ProjectWorkspaceRecoverability = "none" | "fix_config" | "repair_filesystem";

export interface ProjectWorkspaceReadiness {
  configured: boolean;
  status: ProjectWorkspaceReadinessStatus;
  workspaceDirectory: string;
  personDirectory: string;
  configurationSource: ProjectWorkspaceConfiguration["source"];
  recoverability: ProjectWorkspaceRecoverability;
  errorCode?: string;
}

export function getProjectWorkspaceReadiness(config: ProjectWorkspaceConfiguration): ProjectWorkspaceReadiness {
  const personDirectory = resolve(config.workspaceDirectory, ".person");
  const base = {
    configured: config.source === "env",
    workspaceDirectory: config.workspaceDirectory,
    personDirectory,
    configurationSource: config.source
  };

  try {
    if (!existsSync(config.workspaceDirectory)) {
      return { ...base, status: "not_prepared", recoverability: "none" };
    }
    if (!statSync(config.workspaceDirectory).isDirectory()) {
      return { ...base, status: "invalid", errorCode: "path_not_directory", recoverability: "fix_config" };
    }
    if (!existsSync(personDirectory)) {
      return { ...base, status: "not_prepared", recoverability: "none" };
    }
    if (!statSync(personDirectory).isDirectory()) {
      return { ...base, status: "invalid", errorCode: "path_not_directory", recoverability: "repair_filesystem" };
    }

    const manifestPath = resolve(personDirectory, "manifest.json");
    if (!existsSync(manifestPath)) {
      return { ...base, status: "invalid", errorCode: "manifest_malformed", recoverability: "repair_filesystem" };
    }
    const manifest = readProjectWorkspaceManifestIfExists(manifestPath);
    if (manifest) {
      assertProjectWorkspaceManifestCompatible(manifest, {
        rootDir: config.workspaceDirectory,
        personDir: personDirectory
      });
    }
    return { ...base, status: "ready", recoverability: "none" };
  } catch (error) {
    if (error instanceof ProjectWorkspaceError) {
      return {
        ...base,
        status: "invalid",
        errorCode: error.code,
        recoverability: error.code === "empty_path" ? "fix_config" : "repair_filesystem"
      };
    }
    return { ...base, status: "invalid", errorCode: "project_workspace_unavailable", recoverability: "repair_filesystem" };
  }
}
