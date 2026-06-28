import { access, mkdir, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { resolve } from "node:path";

import type { LocalTraceConfiguration } from "./config.js";

export interface PreparedLocalTraceWorkspace {
  rootDir: string;
  personaDir: string;
  traceDir: string;
  dialogueDir: string;
  modelCallsFile: string;
}

export async function prepareLocalTraceWorkspace(
  config: LocalTraceConfiguration
): Promise<PreparedLocalTraceWorkspace | null> {
  if (!config.enabled) {
    return null;
  }
  const rootDir = config.workspaceDirectory;
  if (!rootDir) {
    throw new Error("Local trace workspace directory is required.");
  }

  await ensureDirectory(rootDir);
  await access(rootDir, constants.W_OK);

  const personaDir = resolve(rootDir, ".persona");
  const traceDir = resolve(personaDir, "trace");
  const dialogueDir = resolve(personaDir, "dialogue");
  await mkdir(traceDir, { recursive: true });
  await mkdir(dialogueDir, { recursive: true });

  return {
    rootDir,
    personaDir,
    traceDir,
    dialogueDir,
    modelCallsFile: resolve(traceDir, "model-calls.jsonl")
  };
}

async function ensureDirectory(path: string): Promise<void> {
  try {
    const info = await stat(path);
    if (!info.isDirectory()) {
      throw new Error(`Local trace workspace path is not a directory: ${path}`);
    }
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      await mkdir(path, { recursive: true });
      return;
    }
    throw error;
  }
}
