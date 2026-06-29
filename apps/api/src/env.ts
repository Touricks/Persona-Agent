import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { readLocalTraceConfig, type LocalTraceConfiguration } from "@persona-agent/local-trace";
import { readProjectWorkspaceConfig, type ProjectWorkspaceConfiguration } from "@persona-agent/local-workspace";

export type ApiEnv = {
  port: number;
  databaseUrl: string;
  redisUrl: string;
  textApiKey?: string;
  textBaseUrl?: string;
  textEndpointId?: string;
  localTrace: LocalTraceConfiguration;
  projectWorkspace: ProjectWorkspaceConfiguration;
};

export function readApiEnv(env: NodeJS.ProcessEnv = process.env): ApiEnv {
  const shouldReadLocalEnv = env === process.env;
  const mergedEnv = shouldReadLocalEnv ? { ...readDotEnvLocal(), ...env } : env;
  return {
    port: Number(mergedEnv.API_PORT ?? 8787),
    databaseUrl:
      mergedEnv.DATABASE_URL ?? "postgres://persona_agent:persona_agent@localhost:5433/persona_agent",
    redisUrl: mergedEnv.REDIS_URL ?? "redis://localhost:6380",
    ...(mergedEnv.TEXT_API_KEY ? { textApiKey: mergedEnv.TEXT_API_KEY } : {}),
    ...(mergedEnv.TEXT_BASE_URL ? { textBaseUrl: mergedEnv.TEXT_BASE_URL } : {}),
    ...(mergedEnv.TEXT_ENDPOINT_ID ? { textEndpointId: mergedEnv.TEXT_ENDPOINT_ID } : {}),
    localTrace: readLocalTraceConfig(mergedEnv),
    projectWorkspace: readProjectWorkspaceConfig(mergedEnv)
  };
}

export function findDotEnvLocal(startDir = process.cwd()): string | undefined {
  let currentDir = resolve(startDir);

  while (true) {
    const candidate = resolve(currentDir, ".env.local");
    if (existsSync(candidate)) {
      return candidate;
    }

    const parentDir = dirname(currentDir);
    if (parentDir === currentDir) {
      return undefined;
    }

    currentDir = parentDir;
  }
}

function readDotEnvLocal(envPath = findDotEnvLocal()): NodeJS.ProcessEnv {
  if (!envPath) {
    return {};
  }

  if (!existsSync(envPath)) {
    return {};
  }

  return Object.fromEntries(
    readFileSync(envPath, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"))
      .map((line) => {
        const separator = line.indexOf("=");
        if (separator === -1) {
          return [line, ""];
        }
        const key = line.slice(0, separator).trim();
        const value = line.slice(separator + 1).trim().replace(/^["']|["']$/g, "");
        return [key, value];
      })
  );
}
